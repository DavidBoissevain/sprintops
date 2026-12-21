import type { Api } from './http.ts'

// A string in an OData query, with each quote doubled.
const literal = (text: string) => `'${text.replaceAll("'", "''")}'`

export const analyticsEndpoints = ({ connection, urls: { analytics }, request }: Api) => ({
  // The remaining work on the team's open tasks in a sprint, summed per day from the
  // daily snapshots, as in Microsoft's sprint burndown sample (D87). `taskTypes` are the
  // task backlog's types. A day with no open task has no row.
  burndownSnapshots: (iterationPath: string, taskTypes: string[]) => {
    const types = taskTypes.map((type) => `WorkItemType eq ${literal(type)}`).join(' or ')
    const filter = [
      `Iteration/IterationPath eq ${literal(iterationPath)}`,
      `Teams/any(t: t/TeamName eq ${literal(connection.team)})`,
      `(${types})`,
      "StateCategory ne 'Completed'",
      "StateCategory ne 'Removed'",
      'DateValue ge Iteration/StartDate',
      'DateValue le Iteration/EndDate',
    ].join(' and ')
    const apply = `filter(${filter})/groupby((DateSK), aggregate(RemainingWork with sum as Remaining))`
    return request<{ value: BurndownSnapshot[] }>(`${analytics}/WorkItemSnapshot?$apply=${encodeURIComponent(apply)}`)
  },
})

// `DateSK` is the day as a number, such as 20261218. `Remaining` is empty when no open
// task on that day has remaining work filled in.
export interface BurndownSnapshot {
  DateSK: number
  Remaining: number | null
}
