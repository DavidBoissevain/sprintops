import { apiVersion, commentsApiVersion, type Api } from './http.ts'

export const workItemEndpoints = ({ urls: { organization, project, team }, send, request, get, post, write, patch }: Api) => ({
  // The fields a work item type has in this project's process.
  typeFields: (type: string) =>
    get<{ value: WorkItemTypeField[] }>(`${project}/_apis/wit/workitemtypes/${encodeURIComponent(type)}/fields`),
  // The states a work item type has in this project's process, in workflow order.
  workItemTypeStates: (type: string) =>
    get<{ value: WorkItemTypeState[] }>(`${project}/_apis/wit/workitemtypes/${encodeURIComponent(type)}/states`),
  queryLinks: (query: string) => post<LinkQueryResult>(`${team}/_apis/wit/wiql`, { query }),
  // A flat WIQL query over the project, for the ids it finds.
  queryIds: (query: string) => post<{ workItems: { id: number }[] }>(`${project}/_apis/wit/wiql`, { query }),
  workItems: (ids: number[], fields: string[]) =>
    post<{ value: WorkItem[] }>(`${project}/_apis/wit/workitemsbatch`, { ids, fields }),
  workItem: (id: number) => request<WorkItem>(`${project}/_apis/wit/workitems/${id}?$expand=relations&${apiVersion}`),
  workItemUrl: (id: number) => `${organization}/_apis/wit/workItems/${id}`,
  // Newest first, so past 200 the oldest are the ones left out.
  comments: (id: number) =>
    request<{ comments: WorkItemComment[] }>(
      `${project}/_apis/wit/workItems/${id}/comments?$top=200&order=desc&$expand=renderedText&${commentsApiVersion}`,
    ),
  // `html` can hold mentions, which notify the people they name.
  addComment: (id: number, html: string) =>
    request<WorkItemComment>(`${project}/_apis/wit/workItems/${id}/comments?format=html&${commentsApiVersion}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: html }),
    }),
  // A Markdown comment becomes an HTML one.
  updateComment: (id: number, commentId: number, html: string) =>
    request<WorkItemComment>(`${project}/_apis/wit/workItems/${id}/comments/${commentId}?format=html&${commentsApiVersion}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: html }),
    }),
  // For good: a deleted comment can't be restored. The answer has no body.
  deleteComment: async (id: number, commentId: number) => {
    await send(`${project}/_apis/wit/workItems/${id}/comments/${commentId}?${commentsApiVersion}`, { method: 'DELETE' })
  },
  createWorkItem: (type: string, operations: PatchOperation[]) =>
    write<WorkItem>('POST', `${project}/_apis/wit/workitems/$${encodeURIComponent(type)}`, operations, 'application/json-patch+json'),
  updateWorkItem: (id: number, operations: PatchOperation[]) =>
    patch<WorkItem>(`${project}/_apis/wit/workitems/${id}`, operations, 'application/json-patch+json'),
  // To the Recycle Bin, never permanently. Each id has its own result code.
  deleteWorkItems: (ids: number[]) =>
    post<{ results: WorkItemDeleteResult[] }>(`${project}/_apis/wit/workitemsdelete`, { ids, destroy: false, skipNotifications: false }),
  restoreWorkItem: (id: number) =>
    patch<WorkItemDeleteResult>(`${project}/_apis/wit/recyclebin/${id}`, { isDeleted: false }, 'application/json'),
  reorder: (operation: ReorderOperation) =>
    patch<{ value: { id: number; order: number }[] }>(`${team}/_apis/work/workitemsorder`, operation, 'application/json'),
  // The same within a sprint, as Azure DevOps' sprint backlog does. Unlike the team
  // reorder, it also moves closed items, which aren't on the team's backlog: the
  // team reorder refuses those with TF400486 (`spike/sprint-done-reorder-probe.mjs`, 2026-12-20).
  reorderInSprint: (iterationId: string, operation: ReorderOperation & { iterationPath: string }) =>
    patch<{ value: { id: number; order: number }[] }>(
      `${team}/_apis/work/iterations/${encodeURIComponent(iterationId)}/workitemsorder`,
      operation,
      'application/json',
    ),
})

export interface WorkItemTypeField {
  referenceName: string
  name: string
}

export interface WorkItemTypeState {
  name: string
  color: string
  category: string
}

export interface LinkQueryResult {
  workItemRelations: { source: { id: number } | null; target: { id: number } }[]
}

export interface WorkItem {
  id: number
  rev: number
  fields: Record<string, unknown>
  relations?: WorkItemRelation[]
}

export interface WorkItemRelation {
  rel: string
  url: string
  // A file has all of these.
  attributes?: { name?: string; resourceSize?: number; authorizedDate?: string }
}

// `code` is the HTTP status for this one item, and `message` says why it failed.
export interface WorkItemDeleteResult {
  id: number
  code: number
  message?: string
}

export interface WorkItemComment {
  id: number
  // What was written, in `format`. Show it with `commentHtml`.
  text: string
  format?: 'html' | 'markdown'
  renderedText: string
  createdBy: { id: string; displayName: string; uniqueName: string; imageUrl?: string }
  createdDate: string
}

export interface PatchOperation {
  op: 'add' | 'remove' | 'test'
  path: string
  value?: unknown
}

export interface ReorderOperation {
  ids: number[]
  parentId: number
  previousId: number
  nextId: number
}
