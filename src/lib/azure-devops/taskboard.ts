import { apiVersion, type Api } from './http.ts'

export const taskboardEndpoints = ({ urls: { team }, send, get }: Api) => ({
  // The team's taskboard columns, each with the state it stands for per task type.
  taskboardColumns: () => get<TaskboardColumns>(`${team}/_apis/work/taskboardcolumns`),
  // The column each task of a sprint is in. Two columns can share a state, so the
  // state alone doesn't say (checked 2026-12-18).
  taskboardWorkItems: (iterationId: string) =>
    get<{ value: TaskboardWorkItemColumn[] }>(`${team}/_apis/work/taskboardworkitems/${encodeURIComponent(iterationId)}`),
  // Puts a task in one of the sprint's taskboard columns, by the column's name. Only
  // between columns of the task's current state: Azure DevOps refuses any other
  // column until the state is changed (checked 2026-12-18). The response body isn't
  // read. Never retried (D35).
  moveToTaskboardColumn: async (iterationId: string, workItemId: number, column: string) => {
    await send(`${team}/_apis/work/taskboardworkitems/${encodeURIComponent(iterationId)}/${workItemId}?${apiVersion}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newColumn: column }),
    })
  },
  // A sprint's backlog items and tasks of this team, with parent links.
  iterationWorkItems: (iterationId: string) =>
    get<IterationWorkItems>(`${team}/_apis/work/teamsettings/iterations/${encodeURIComponent(iterationId)}/workitems`),
})

export interface TaskboardColumn {
  id: string
  name: string
  order: number
  mappings: { workItemType: string; state: string }[]
}

export interface TaskboardColumns {
  columns: TaskboardColumn[]
  isCustomized: boolean
  isValid: boolean
}

export interface TaskboardWorkItemColumn {
  workItemId: number
  state: string
  column: string
  columnId: string
}

// `rel` is null for a top-level item, with `source` null too.
export interface IterationWorkItems {
  workItemRelations: { rel: string | null; source: { id: number } | null; target: { id: number } }[]
}
