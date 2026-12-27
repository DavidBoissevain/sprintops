import type { BacklogNode } from '../backlog/backlog-tree.ts'

// An Epic in the tray's list, with the Features below it that are not on the
// plan yet. The last group has no Epic: Features whose Epic is closed or missing.
export interface TrayGroup {
  epic?: BacklogNode
  open: BacklogNode[]
  plannedCount: number
}

export const groupKeyOf = (group: TrayGroup) => group.epic?.id ?? 0

// The tray's groups, in backlog order (David, 2026-12-16: option D of
// design/plan-tray-options.html).
export function trayGroups(
  tree: BacklogNode[],
  portfolioTypes: string[],
  topType: string | undefined,
  planned: (node: BacklogNode) => boolean,
): TrayGroup[] {
  const portfolio = new Set(portfolioTypes)
  const isPortfolio = (node: BacklogNode) => portfolio.has(node.type)
  const below = (node: BacklogNode): BacklogNode[] => node.children.filter(isPortfolio).flatMap((child) => [child, ...below(child)])
  const groupOf = (items: BacklogNode[], epic?: BacklogNode): TrayGroup => ({
    epic,
    open: items.filter((node) => !planned(node)),
    plannedCount: items.filter(planned).length,
  })

  const roots = tree.filter(isPortfolio)
  const groups = roots.filter((node) => node.type === topType).map((epic) => groupOf(below(epic), epic))
  const loose = roots.filter((node) => node.type !== topType).flatMap((node) => [node, ...below(node)])
  return loose.length ? [...groups, groupOf(loose)] : groups
}

// What the tray's [+] makes below a top item, such as "Feature". Nothing when the
// level below isn't on the plan, such as backlog items.
export function newChildType(topType: string | undefined, childTypes: Record<string, string>, portfolioTypes: string[]) {
  const child = topType && childTypes[topType]
  return child && portfolioTypes.includes(child) ? child : undefined
}

export const wordsOf = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean)

const matches = (node: BacklogNode, words: string[]) => words.every((word) => `${node.title} ${node.id}`.toLowerCase().includes(word))

// A search on an Epic keeps all its Features; otherwise only the Features found.
export function filterGroups(groups: TrayGroup[], words: string[]): TrayGroup[] {
  if (words.length === 0) return groups
  return groups.flatMap((group) => {
    if (group.epic && matches(group.epic, words)) return [group]
    const open = group.open.filter((node) => matches(node, words))
    return open.length ? [{ ...group, open }] : []
  })
}
