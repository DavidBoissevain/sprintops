import type { Iteration } from '../../../lib/azure-devops.ts'
import type { BacklogNode, BacklogRow } from '../backlog-tree.ts'
import { firstNameFirst, formatSprintDates, progressOf, type StateCategories } from '../../../lib/presentation.ts'
import { iterationLabel } from '../item-dialog/item-details.ts'

export const facets = ['type', 'state', 'assignedTo', 'iteration', 'tags', 'areaPath'] as const
export type Facet = (typeof facets)[number]

export interface BacklogFilter {
  keyword: string
  // Selected values per facet. An empty string stands for "none", such as Unassigned.
  selected: Partial<Record<Facet, string[]>>
}

export const emptyFilter: BacklogFilter = { keyword: '', selected: {} }

// Fields the filters need, whichever columns are shown.
export const filterFields = ['System.IterationPath', 'System.AreaPath', 'System.Tags']

export const facetLabels: Record<Facet, string> = {
  type: 'Type',
  state: 'State',
  assignedTo: 'Assigned to',
  iteration: 'Iteration',
  tags: 'Tags',
  areaPath: 'Area path',
}

const noneLabels: Record<Facet, string> = {
  type: 'No type',
  state: 'No state',
  assignedTo: 'Unassigned',
  iteration: 'No iteration',
  tags: 'No tags',
  areaPath: 'No area',
}

export const isFiltering = (filter: BacklogFilter) => activeFilterCount(filter) > 0

// The keyword and each field with values picked count as one filter each.
export const activeFilterCount = (filter: BacklogFilter) =>
  (filter.keyword.trim() === '' ? 0 : 1) + Object.values(filter.selected).filter((values) => values.length > 0).length

export function splitTags(value: unknown) {
  return typeof value === 'string'
    ? value
        .split(';')
        .map((tag) => tag.trim())
        .filter(Boolean)
    : []
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

// The values a node has for a facet. A root iteration path means "not in a sprint".
export function facetValues(node: BacklogNode, facet: Facet): string[] {
  switch (facet) {
    case 'type':
      return [node.type]
    case 'state':
      return [node.state]
    case 'assignedTo':
      return [node.assignedTo ?? '']
    case 'iteration': {
      const path = text(node.fields['System.IterationPath'])
      return [iterationLabel(path) ? path : '']
    }
    case 'tags': {
      const tags = splitTags(node.fields['System.Tags'])
      return tags.length ? tags : ['']
    }
    case 'areaPath':
      return [text(node.fields['System.AreaPath'])]
  }
}

export function facetValueLabel(facet: Facet, value: string) {
  if (!value) return noneLabels[facet]
  if (facet === 'iteration') return iterationLabel(value)?.name ?? value
  if (facet === 'assignedTo') return firstNameFirst(value)
  return value
}

function matches(node: BacklogNode, filter: BacklogFilter, keyword: string) {
  if (keyword && !node.title.toLowerCase().includes(keyword) && !String(node.id).includes(keyword)) return false
  return facets.every((facet) => {
    const wanted = filter.selected[facet]
    return !wanted?.length || facetValues(node, facet).some((value) => wanted.includes(value))
  })
}

// Matching items with their ancestors, which come back as context (D50). Every
// ancestor of a match is open, whatever was collapsed.
export function filterRows(tree: BacklogNode[], filter: BacklogFilter): BacklogRow[] {
  const keyword = filter.keyword.trim().toLowerCase()

  function collect(nodes: BacklogNode[], depth: number): BacklogRow[] {
    return nodes.flatMap((node) => {
      const below = collect(node.children, depth + 1)
      const hit = matches(node, filter, keyword)
      return hit || below.length ? [{ node, depth, context: !hit }, ...below] : []
    })
  }

  return collect(tree, 0)
}

export function countItems(tree: BacklogNode[]): number {
  return tree.reduce((sum, node) => sum + 1 + countItems(node.children), 0)
}

export interface FacetOption {
  value: string
  label: string
  count: number
  // The person's photo, for Assigned to.
  imageUrl?: string
  // For Iteration: the sprint's dates, and whether it is the current one.
  dates?: string
  current?: boolean
}

function sprintInfo(iterations: Iteration[], value: string) {
  const sprint = iterations.find(({ path }) => path === value)
  if (!sprint) return {}
  const { startDate, finishDate, timeFrame } = sprint.attributes
  return {
    ...(startDate && finishDate && { dates: formatSprintDates(startDate, finishDate) }),
    ...(timeFrame === 'current' && { current: true }),
  }
}

function assigneeImage(node: BacklogNode) {
  const identity = node.fields['System.AssignedTo'] as { imageUrl?: unknown } | undefined
  return typeof identity?.imageUrl === 'string' ? identity.imageUrl : undefined
}

// Sprints by start date. Paths the team's list doesn't date come after, by name.
function sprintRank(iterations: Iteration[]) {
  const starts = new Map(iterations.map(({ path, attributes }) => [path, attributes.startDate]))
  return (value: string) => {
    const start = starts.get(value)
    return start ? Date.parse(start) : Number.MAX_SAFE_INTEGER
  }
}

// Types in the backlog's own order, states from not started to done, sprints by
// date, the rest by name, with "none" last.
export function facetOptions(
  tree: BacklogNode[],
  facet: Facet,
  types: string[] = [],
  iterations: Iteration[] = [],
  categories?: StateCategories,
): FacetOption[] {
  const counts = new Map<string, number>()
  const images = new Map<string, string>()
  const seen: string[] = []
  const visit = (nodes: BacklogNode[]) => {
    for (const node of nodes) {
      for (const value of facetValues(node, facet)) {
        if (!counts.has(value)) seen.push(value)
        counts.set(value, (counts.get(value) ?? 0) + 1)
        const image = facet === 'assignedTo' && value ? assigneeImage(node) : undefined
        if (image && !images.has(value)) images.set(value, image)
      }
      visit(node.children)
    }
  }
  visit(tree)

  const rank =
    facet === 'type'
      ? (value: string) => types.indexOf(value)
      : facet === 'state'
        ? (value: string) => progressOf(value, categories)
        : facet === 'iteration'
          ? sprintRank(iterations)
          : () => 0
  const options = seen.map((value) => ({
    value,
    label: facetValueLabel(facet, value),
    count: counts.get(value) ?? 0,
    ...(images.has(value) && { imageUrl: images.get(value) }),
    ...(facet === 'iteration' && sprintInfo(iterations, value)),
  }))
  return options.sort(
    (a, b) =>
      Number(!a.value) - Number(!b.value) ||
      rank(a.value) - rank(b.value) ||
      a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
  )
}

// The sprint the Iteration list opens on: the current one, or the next one with
// items when the current sprint has none. The options are in date order.
export function currentSprintValue(options: FacetOption[], iterations: Iteration[]) {
  const notPast = new Set(
    iterations.filter(({ attributes: { timeFrame } }) => timeFrame === 'current' || timeFrame === 'future').map(({ path }) => path),
  )
  return options.find(({ value }) => notPast.has(value))?.value
}

export function toggleValue(filter: BacklogFilter, facet: Facet, value: string): BacklogFilter {
  const current = filter.selected[facet] ?? []
  const next = current.includes(value) ? current.filter((other) => other !== value) : [...current, value]
  return { ...filter, selected: { ...filter.selected, [facet]: next } }
}

export function clearFacet(filter: BacklogFilter, facet: Facet): BacklogFilter {
  return { ...filter, selected: { ...filter.selected, [facet]: [] } }
}
