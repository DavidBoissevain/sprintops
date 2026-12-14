import type { BacklogLink, BacklogNode } from '../backlog-tree.ts'

// An item sent to the Recycle Bin, with the parent it had, so an undo can link it back.
export interface DeletedItem {
  id: number
  parent?: number
  title?: string
}

// The children of the selected items at any depth, from the descendants query,
// without the selected items themselves.
export function childIds(selected: BacklogNode[], links: BacklogLink[]): number[] {
  const selectedIds = new Set(selected.map(({ id }) => id))
  const children = new Map<number, number[]>()
  for (const { parent, child } of links) children.set(parent, [...(children.get(parent) ?? []), child])

  const found = new Set<number>()
  const visit = (id: number) => {
    for (const child of children.get(id) ?? []) {
      if (found.has(child) || selectedIds.has(child)) continue
      found.add(child)
      visit(child)
    }
  }
  for (const id of selectedIds) visit(id)
  return [...found]
}

// What to delete: the selected items, and their children when asked. An item
// selected under another selected item counts once.
export function deleteTargets(selected: BacklogNode[], links: BacklogLink[], withChildren: boolean): DeletedItem[] {
  const items = selected.map(({ id, parent, title }) => ({ id, parent, title }))
  if (!withChildren) return items

  const parentOf = new Map(links.map(({ parent, child }) => [child, parent]))
  return [...items, ...childIds(selected, links).map((id) => ({ id, parent: parentOf.get(id) }))]
}

// The tree without the deleted items. Children that stay move to the top level,
// as they will after a reload, and the top level keeps its order within each type.
export function withoutItems(tree: BacklogNode[], ids: ReadonlySet<number>, types: string[]): BacklogNode[] {
  const orphans: BacklogNode[] = []
  const prune = (nodes: BacklogNode[], parentDeleted: boolean): BacklogNode[] =>
    nodes.flatMap((node) => {
      if (ids.has(node.id)) {
        prune(node.children, true)
        return []
      }
      const kept = { ...node, children: prune(node.children, false) }
      if (parentDeleted) {
        orphans.push(kept)
        return []
      }
      return [kept]
    })

  const roots = prune(tree, false)
  const depth = (node: BacklogNode) => {
    const index = types.indexOf(node.type)
    return index === -1 ? types.length : index
  }
  return [...roots, ...orphans].sort((a, b) => depth(a) - depth(b))
}
