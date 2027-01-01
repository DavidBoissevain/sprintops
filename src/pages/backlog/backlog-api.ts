import {
  AzureDevOpsError,
  retryOnReset,
  type AzureDevOpsClient,
  type BacklogConfiguration,
  type BacklogLevel,
  type PatchOperation,
  type TeamFieldValue,
  type TeamFieldValues,
  type TeamSettings,
  type WorkItem,
} from '../../lib/azure-devops.ts'
import type { StateCategories } from '../../lib/presentation.ts'
import { availableColumns, columnCatalogue } from './table/backlog-columns.ts'
import { filterFields } from './filter/backlog-filter.ts'
import type { BacklogMove } from './move/backlog-move.ts'
import { buildTree, type BacklogItem, type BacklogLink, type BacklogNode } from './backlog-tree.ts'

const closedStates = ['Done', 'Closed', 'Removed']
const parentChildLink = 'System.LinkTypes.Hierarchy-Forward'
const childParentLink = 'System.LinkTypes.Hierarchy-Reverse'
export const batchSize = 200

export class MoveConflictError extends Error {
  constructor() {
    super('This item was moved in Azure DevOps in the meantime')
  }
}

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`
export const quoteList = (values: string[]) => values.map(quote).join(', ')

const backlogLevels = (configuration: BacklogConfiguration) =>
  [...configuration.portfolioBacklogs, configuration.requirementBacklog].sort((a, b) => b.rank - a.rank)

// The Epic and Feature levels: every level above the backlog items. The delivery plan shows these.
export const portfolioTypes = (configuration: BacklogConfiguration) =>
  configuration.portfolioBacklogs.flatMap((level) => level.workItemTypes.map((type) => type.name))

// Epics and Features have these; backlog items don't. The delivery plan places items by them first, then by sprint (D96).
export const startDateField = 'Microsoft.VSTS.Scheduling.StartDate'
export const targetDateField = 'Microsoft.VSTS.Scheduling.TargetDate'
const planFields = [startDateField, targetDateField]

// The type a new item at this level gets.
const defaultType = (level: BacklogLevel): string | undefined => level.defaultWorkItemType?.name ?? level.workItemTypes[0]?.name

// From the top level down: Epic, Feature, Product Backlog Item.
export function backlogTypes(configuration: BacklogConfiguration) {
  return backlogLevels(configuration).flatMap((level) => level.workItemTypes.map((type) => type.name))
}

// Each type to the type a new child of it gets: the default type of the level
// below. By level, so a Bug next to the backlog items gets no children.
export function childTypes(configuration: BacklogConfiguration): Record<string, string> {
  const levels = backlogLevels(configuration)
  return Object.fromEntries(
    levels.slice(0, -1).flatMap((level, index) => {
      const child = defaultType(levels[index + 1])
      return child ? level.workItemTypes.map((type) => [type.name, child] as const) : []
    }),
  )
}

// The type the top level's "New" button creates.
export const topType = (configuration: BacklogConfiguration) => defaultType(backlogLevels(configuration)[0])

// Every type's states in one list. In the built-in processes a name means the same
// on each type, apart from Resolved, which `progressOf` places itself.
export const stateCategories = (configuration: BacklogConfiguration): StateCategories =>
  Object.assign({}, ...(configuration.workItemTypeMappedStates ?? []).map(({ states }) => states))

// Where a new item goes: the team's default area and iteration, as in Azure DevOps' own backlog.
export interface CreateDefaults {
  area: string
  iteration: string
}

export function createDefaults(team: TeamFieldValues, settings: TeamSettings, project: string): CreateDefaults {
  return { area: team.defaultValue, iteration: settingsPath(settings.defaultIteration ?? settings.backlogIteration, project) }
}

// The full path of an iteration in the team settings. The root iteration comes
// with an empty path. A default iteration set by the @currentIteration macro comes
// relative to the root, as `\Sprint 1`, which Azure DevOps refuses on a work item;
// the root is named after the project.
export function settingsPath(iteration: TeamSettings['backlogIteration'], project: string) {
  const path = iteration.path || iteration.name
  return path.startsWith('\\') ? `${project}${path}` : path
}

// In one of the team's areas. `prefix` is the side of a link query, such as "[Source].".
export const inAreas = (areas: TeamFieldValue[], prefix = '') =>
  `(${areas.map(({ value, includeChildren }) => `${prefix}[System.AreaPath] ${includeChildren ? 'UNDER' : '='} ${quote(value)}`).join(' OR ')})`

export function backlogQuery(types: string[], areas: TeamFieldValue[]) {
  const condition = (side: 'Source' | 'Target') =>
    `[${side}].[System.WorkItemType] IN (${quoteList(types)}) AND [${side}].[System.State] NOT IN (${quoteList(closedStates)}) AND ${inAreas(areas, `[${side}].`)}`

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
  const [configuration, team, settings] = await Promise.all([client.backlogConfiguration(), client.teamFieldValues(), client.teamSettings()])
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
  const extraFields = [...new Set([...columns.map((column) => column.field), ...filterFields, ...planFields])].filter((field) =>
    fieldNames.has(field),
  )
  const fields = fieldsToRequest(extraFields, fieldNames, orderField)
  const batches = []
  for (let start = 0; start < ids.length; start += batchSize) {
    batches.push(client.workItems(ids.slice(start, start + batchSize), fields))
  }
  const results = await Promise.all(batches)
  const items = results.flatMap(({ value }) => value.map((workItem) => toItem(workItem, orderField, extraFields)))

  return {
    tree: buildTree(items, links, types),
    types,
    portfolioTypes: portfolioTypes(configuration),
    childTypes: childTypes(configuration),
    topType: topType(configuration),
    stateCategories: stateCategories(configuration),
    createDefaults: createDefaults(team, settings, client.teamKey[0]),
    // What a new item made in the delivery plan's tray gets, so it waits there (D96).
    backlogIteration: settingsPath(settings.backlogIteration, client.teamKey[0]),
    orderField,
    effortField,
    columns,
    // What the delivery plan loads finished items with (D99).
    areas: team.values,
    fields,
    extraFields,
  }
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

export interface NewItem {
  type: string
  title: string
  parent?: number
  // Instead of the team's default iteration.
  iteration?: string
  // The last item at the new item's place in the backlog, which it goes below (D34).
  lastSiblingId?: number
}

export function createOperations({ title, parent, iteration }: NewItem, defaults: CreateDefaults, parentUrl?: string): PatchOperation[] {
  return [
    { op: 'add', path: '/fields/System.Title', value: title },
    { op: 'add', path: '/fields/System.AreaPath', value: defaults.area },
    { op: 'add', path: '/fields/System.IterationPath', value: iteration ?? defaults.iteration },
    ...(parent === undefined || !parentUrl ? [] : [{ op: 'add' as const, path: '/relations/-', value: { rel: childParentLink, url: parentUrl } }]),
  ]
}

export type CreateClient = Pick<AzureDevOpsClient, 'createWorkItem' | 'workItemUrl' | 'reorder'>

// One POST makes the item with its parent link, then a reorder puts it at the
// bottom. Neither is retried (D35). A failed reorder leaves the item made, so it
// comes back as `placementFailure` instead of an error.
export async function createItem(client: CreateClient, item: NewItem, defaults: CreateDefaults) {
  const parentUrl = item.parent === undefined ? undefined : client.workItemUrl(item.parent)
  const workItem = await client.createWorkItem(item.type, createOperations(item, defaults, parentUrl))
  try {
    await client.reorder({ ids: [workItem.id], parentId: item.parent ?? 0, previousId: item.lastSiblingId ?? 0, nextId: 0 })
    return { workItem }
  } catch (error) {
    return { workItem, placementFailure: reasonOf(error) }
  }
}

// The item a new one goes below: the parent's last child, or the last top-level item of its type.
export function lastSiblingId(tree: BacklogNode[], parent: BacklogNode | undefined, type: string) {
  const siblings = parent ? parent.children : tree.filter((node) => node.type === type)
  return siblings.at(-1)?.id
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

export const reasonOf = (error: unknown) =>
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
