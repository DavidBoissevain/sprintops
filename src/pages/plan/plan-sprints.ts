import type { IterationNode, IterationNodeCreate } from '../../lib/azure-devops.ts'
import { isoOf, type Sprint } from './plan-layout.ts'

// Where a sprint sits under the project's iteration root, from a team sprint's path:
// "Fabrikam\Sprint 10" gives "" (the root) and "Fabrikam\Release 1\Sprint 3" gives "Release 1".
export const parentPathOf = (iterationPath: string) => iterationPath.split('\\').slice(1, -1).join('\\')

// Azure DevOps keeps sibling names unique regardless of case, so a node named like
// the new sprint ("sprint 11" for "Sprint 11") is that sprint already: the team
// gets that node instead of a second one, which Azure DevOps would refuse.
export const existingNode = (siblings: IterationNode[] | undefined, name: string) =>
  siblings?.find((node) => node.name.toLocaleLowerCase() === name.toLocaleLowerCase())

export const sprintNode = ({ name, start, end }: Sprint): IterationNodeCreate => ({
  name,
  attributes: { startDate: isoOf(start), finishDate: isoOf(end) },
})
