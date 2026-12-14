import { AzureDevOpsError, retryOnReset, type AzureDevOpsClient, type BacklogConfiguration, type PatchOperation, type TeamFieldValue, type WorkItem } from '../../lib/azure-devops.ts'
import { availableColumns, columnCatalogue } from './table/backlog-columns.ts'
import { filterFields } from './filter/backlog-filter.ts'
import type { BacklogMove } from './move/backlog-move.ts'
import { buildTree, type BacklogItem, type BacklogLink } from './backlog-tree.ts'

const closedStates = ['Done', 'Closed', 'Removed']
const parentChildLink = 'System.LinkTypes.Hierarchy-Forward'
const childParentLink = 'System.LinkTypes.Hierarchy-Reverse'
const batchSize = 200

export class MoveConflictError extends Error {
  constructor() {
    super('This item was moved in Azure DevOps in the meantime')
  }
}

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`
const quoteList = (values: string[]) => values.map(quote).join(', ')

// From the top level down: Epic, Feature, Product Backlog Item.
export function backlogTypes(configuration: BacklogConfiguration) {
  return [...configuration.portfolioBacklogs, configuration.requirementBacklog]
    .sort((a, b) => b.rank - a.rank)
    .flatMap((level) => level.workItemTypes.map((type) => type.name))
}

export function backlogQuery(types: string[], areas: TeamFieldValue[]) {
  const condition = (side: 'Source' | 'Target') => {
    const inTeam = areas
      .map(({ value, includeChildren }) => `[${side}].[System.AreaPath] ${includeChildren ? 'UNDER' : '='} ${quote(value)}`)
      .join(' OR ')
    return `[${side}].[System.WorkItemType] IN (${quoteList(types)}) AND [${side}].[System.State] NOT IN (${quoteList(closedStates)}) AND (${inTeam})`
  }

  return `SELECT [System.Id] FROM WorkItemLinks WHERE (${condition('Source')}) AND ([System.Links.LinkType] = '${parentChildLink}') AND (${condition('Target')}) MODE (MayContain)`
}

const baseFields = ['System.Title', 'System.WorkItemType', 'System.State', 'System.AssignedTo', 'System.Parent']

export function toItem(workItem: WorkItem, orderField: string, extraFields: string[] = []): BacklogItem {
  const { fields } = workItem
  const assignedTo = fields['System.AssignedTo'] as { displayName: string } | undefined
  return {
    id: workItem.id,
    title: fields['System.Title'] as string,
    type: fields['System.WorkItemType'] as string,
    state: fields['System.State'] as string,
    assignedTo: assignedTo?.displayName,
    order: fields[orderField] as number | undefined,
    parent: fields['System.Parent'] as number | undefined,
    fields: Object.fromEntries(extraFields.flatMap((field) => (field in fields ? [[field, fields[field]]] : []))),
  }
}

// Reference name to display name, for every field any backlog type has.
export async function backlogFieldNames(client: Pick<AzureDevOpsClient, 'typeFields'>, types: string[]) {
  const perType = await Promise.all(types.map((type) => retryOnReset(() => client.typeFields(type))))
  return new Map(perType.flatMap(({ value }) => value.map((field) => [field.referenceName, field.name] as const)))
}

// `workitemsbatch` refuses the whole request with TF51535 if one field is unknown,
// so only fields the team's process has are asked for.
export function fieldsToRequest(wanted: string[], fieldNames: Map<string, string>, orderField: string) {
  return [...new Set([...baseFields, orderField, ...wanted.filter((field) => fieldNames.has(field))])]
}

export type Backlog = Awaited<ReturnType<typeof loadBacklog>>

export async function loadBacklog(client: AzureDevOpsClient) {
  const [configuration, team] = await Promise.all([client.backlogConfiguration(), client.teamFieldValues()])
  const types = backlogTypes(configuration)
  const orderField = configuration.backlogFields.typeFields.Order
  const effortField = configuration.backlogFields.typeFields.Effort

  const [fieldNames, { workItemRelations }] = await Promise.all([
    backlogFieldNames(client, types),
    client.queryLinks(backlogQuery(types, team.values)),
  ])

  const ids = [...new Set(workItemRelations.map(({ target }) => target.id))]
  const links: BacklogLink[] = workItemRelations.flatMap(({ source, target }) =>
    source ? [{ parent: source.id, child: target.id }] : [],
  )

  const columns = availableColumns(columnCatalogue(effortField), fieldNames)
  const extraFields = [...new Set([...columns.map((column) => column.field), ...filterFields])].filter((field) => fieldNames.has(field))
  const fields = fieldsToRequest(extraFields, fieldNames, orderField)
  const batches = []
  for (let start = 0; start < ids.length; start += batchSize) {
    batches.push(client.workItems(ids.slice(start, start + batchSize), fields))
  }
  const results = await Promise.all(batches)
  const items = results.flatMap(({ value }) => value.map((workItem) => toItem(workItem, orderField, extraFields)))

  return { tree: buildTree(items, links, types), types, effortField, columns }
}

const parentOf = (workItem: WorkItem) => {
  const relations = workItem.relations ?? []
  const index = relations.findIndex(({ rel }) => rel === childParentLink)
  const relation = relations[index]
  return { index, id: relation ? Number(relation.url.split('/').at(-1)) : undefined }
}

// Link changes don't raise `rev`, so only reading the parent shows that someone
// else moved the item. A single PATCH swaps the links, because an item can have
// only one parent. Without `toParent` the parent link is only removed.
async function changeParent(client: MoveClient, id: number, fromParent: number | undefined, toParent: number | undefined) {
  const workItem = await retryOnReset(() => client.workItem(id))
  const parent = parentOf(workItem)
  if (parent.id !== fromParent) throw new MoveConflictError()

  const operations: PatchOperation[] = [
    { op: 'test', path: '/rev', value: workItem.rev },
    ...(parent.id === undefined ? [] : [{ op: 'remove' as const, path: `/relations/${parent.index}` }]),
    ...(toParent === undefined ? [] : [{ op: 'add' as const, path: '/relations/-', value: { rel: childParentLink, url: client.workItemUrl(toParent) } }]),
  ]
  await client.updateWorkItem(id, operations)
}

export type MoveClient = Pick<AzureDevOpsClient, 'workItem' | 'workItemUrl' | 'updateWorkItem' | 'reorder'>

// The links come first, as in Azure DevOps' own drag, so the order is set under the new parent.
// Every item gets its own link write, then one reorder places them all together.
// A move to the top level leaves the parent link alone, unless `detach` says to remove it.
export async function moveItem(client: MoveClient, { items, toParent, previousId, nextId, detach }: BacklogMove) {
  for (const { id, fromParent } of items) {
    if (toParent !== fromParent && (toParent !== undefined || detach)) await changeParent(client, id, fromParent, toParent)
  }
  await client.reorder({ ids: items.map(({ id }) => id), parentId: toParent ?? 0, previousId, nextId })
}

// Every child of `ids` at any depth, whatever its type or state, as parent links.
export const descendantsQuery = (ids: number[]) =>
  `SELECT [System.Id] FROM WorkItemLinks WHERE ([Source].[System.Id] IN (${ids.join(', ')})) AND ([System.Links.LinkType] = '${parentChildLink}') MODE (Recursive)`

export async function loadDescendants(client: Pick<AzureDevOpsClient, 'queryLinks'>, ids: number[]): Promise<BacklogLink[]> {
  const { workItemRelations } = await retryOnReset(() => client.queryLinks(descendantsQuery(ids)))
  return workItemRelations.flatMap(({ source, target }) => (source ? [{ parent: source.id, child: target.id }] : []))
}

export interface ItemFailure {
  id: number
  reason: string
}

const reasonOf = (error: unknown) =>
  error instanceof AzureDevOpsError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error)

// To the Recycle Bin, in batches. Never retried, as a reset delete may have landed (D35).
export async function deleteItems(client: Pick<AzureDevOpsClient, 'deleteWorkItems'>, ids: number[]) {
  const batches: number[][] = []
  for (let start = 0; start < ids.length; start += batchSize) batches.push(ids.slice(start, start + batchSize))
  const settled = await Promise.allSettled(batches.map((batch) => client.deleteWorkItems(batch)))

  const deleted: number[] = []
  const failures: ItemFailure[] = []
  settled.forEach((result, index) => {
    if (result.status === 'rejected') {
      failures.push(...batches[index].map((id) => ({ id, reason: reasonOf(result.reason) })))
      return
    }
    for (const { id, code, message } of result.value.results) {
      if (code >= 200 && code < 300) deleted.push(id)
      else failures.push({ id, reason: message ?? `Azure DevOps returned HTTP ${code}` })
    }
  })
  return { deleted, failures }
}

export type RestoreClient = Pick<AzureDevOpsClient, 'restoreWorkItem' | 'workItem' | 'workItemUrl' | 'updateWorkItem'>

// The docs don't say whether a restore brings the parent link back, so it is
// put back if it is missing.
async function relink(client: RestoreClient, id: number, parent: number) {
  const workItem = await retryOnReset(() => client.workItem(id))
  if (parentOf(workItem).id !== undefined) return
  await client.updateWorkItem(id, [
    { op: 'test', path: '/rev', value: workItem.rev },
    { op: 'add', path: '/relations/-', value: { rel: childParentLink, url: client.workItemUrl(parent) } },
  ])
}

// Back from the Recycle Bin, one call per item, since there is no batch restore.
// Parent links are checked once every item is back, so a restored parent can take its children.
export async function restoreItems(client: RestoreClient, items: { id: number; parent?: number }[]) {
  const settled = await Promise.allSettled(items.map(({ id }) => client.restoreWorkItem(id)))
  const failures: ItemFailure[] = settled.flatMap((result, index) =>
    result.status === 'rejected' ? [{ id: items[index].id, reason: reasonOf(result.reason) }] : [],
  )
  const missing = new Set(failures.map(({ id }) => id))
  const toLink = items.filter(({ id, parent }) => !missing.has(id) && parent !== undefined && !missing.has(parent))
  const linked = await Promise.allSettled(toLink.map(({ id, parent }) => relink(client, id, parent as number)))
  linked.forEach((result, index) => {
    if (result.status === 'rejected') failures.push({ id: toLink[index].id, reason: `Restored, but its parent link could not be put back: ${reasonOf(result.reason)}` })
  })
  return failures
}
