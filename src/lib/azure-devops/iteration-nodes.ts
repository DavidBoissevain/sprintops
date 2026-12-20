import { apiVersion, type Api } from './http.ts'

// "Release 1\Sprint 3" as a URL path, with each name encoded.
const nodePath = (path: string) =>
  path
    .split('\\')
    .filter(Boolean)
    .map((name) => `/${encodeURIComponent(name)}`)
    .join('')

export const iterationNodeEndpoints = ({ urls: { project }, send, request, post, write }: Api) => ({
  // An iteration node with its children, by its path under the project's iteration
  // root ("" for the root itself), `depth` levels down.
  iterationNode: (path: string, depth = 1) =>
    request<IterationNode>(`${project}/_apis/wit/classificationnodes/Iterations${nodePath(path)}?$depth=${depth}&${apiVersion}`),
  // Names are unique among siblings regardless of case.
  createIteration: (parentPath: string, node: IterationNodeCreate) =>
    post<IterationNode>(`${project}/_apis/wit/classificationnodes/Iterations${nodePath(parentPath)}`, node),
  // Name and dates go together: a node updated with only a name loses its dates
  // (checked 2026-12-18). A new name renames the sprint for every team and item.
  updateIteration: (path: string, node: IterationNodeCreate) =>
    write<IterationNode>('PATCH', `${project}/_apis/wit/classificationnodes/Iterations${nodePath(path)}`, node, 'application/json'),
  // Deletes the node for every team; its work items move to node `reclassifyId`,
  // which may be the root (checked 2026-12-18).
  deleteIteration: async (path: string, reclassifyId: number) => {
    await send(`${project}/_apis/wit/classificationnodes/Iterations${nodePath(path)}?$reclassifyId=${reclassifyId}&${apiVersion}`, { method: 'DELETE' })
  },
})

// A node in the project's iteration tree. A team's sprints are a choice of these.
export interface IterationNode {
  id: number
  identifier: string
  name: string
  path: string
  attributes?: { startDate?: string; finishDate?: string }
  hasChildren?: boolean
  children?: IterationNode[]
}

export interface IterationNodeCreate {
  name: string
  attributes: { startDate: string; finishDate: string }
}
