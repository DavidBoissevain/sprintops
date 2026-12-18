import { retryOnReset, type AzureDevOpsClient, type IterationNode, type IterationNodeCreate } from './azure-devops.ts'
import { isoOf, type Day } from './sprint-dates.ts'

// Where a sprint sits under the project's iteration root, from a team sprint's path:
// "Fabrikam\Sprint 10" gives "" (the root) and "Fabrikam\Release 1\Sprint 3" gives "Release 1".
export const parentPathOf = (iterationPath: string) => iterationPath.split('\\').slice(1, -1).join('\\')

// Azure DevOps keeps sibling names unique regardless of case, so a node named like
// the new sprint ("sprint 11" for "Sprint 11") is that sprint already: the team
// gets that node instead of a second one, which Azure DevOps would refuse.
export const existingNode = (siblings: IterationNode[] | undefined, name: string) =>
  siblings?.find((node) => node.name.toLocaleLowerCase() === name.toLocaleLowerCase())

export interface SprintDraft {
  name: string
  start: Day
  // The last day, included.
  end: Day
}

// Name and both dates always go together: a node updated with only a name loses its
// dates (checked 2026-12-18), so a create or an edit sends all three.
export const sprintNode = ({ name, start, end }: SprintDraft): IterationNodeCreate => ({
  name,
  attributes: { startDate: isoOf(start), finishDate: isoOf(end) },
})

export type SprintNodesClient = Pick<AzureDevOpsClient, 'iterationNode' | 'createIteration' | 'addTeamIteration'>

export interface CreatedSprint {
  node: IterationNode
  // A node with this name was already there: it's left as it is, and the team, when
  // asked for, got that one with its own dates.
  existed: boolean
}

export interface CreateSprintsResult {
  done: CreatedSprint[]
  // The sprint that failed, after which nothing more was tried.
  failed?: { draft: SprintDraft; error: unknown }
}

// Creates each sprint under `parentPath`, one at a time, and with `addToTeam` adds
// it to the team (the plan's Create, D72) or not (the Sprints page, D77). A node with
// the same name is kept as it is. The writes are never retried, and the first failure
// stops the rest; creating again later finds what was already made.
export async function createSprints(
  client: SprintNodesClient,
  parentPath: string,
  drafts: SprintDraft[],
  { addToTeam }: { addToTeam: boolean },
): Promise<CreateSprintsResult> {
  const siblings = (await retryOnReset(() => client.iterationNode(parentPath))).children ?? []
  const done: CreatedSprint[] = []
  for (const draft of drafts) {
    try {
      const existing = existingNode(siblings, draft.name)
      const node = existing ?? (await client.createIteration(parentPath, sprintNode(draft)))
      if (!existing) siblings.push(node)
      if (addToTeam) await client.addTeamIteration(node.identifier)
      done.push({ node, existed: !!existing })
    } catch (error) {
      return { done, failed: { draft, error } }
    }
  }
  return { done }
}
