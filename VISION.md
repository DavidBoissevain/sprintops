# SprintWorks for DevOps vision

SprintWorks for DevOps is an app with a nice UI for the parts of Azure DevOps I use every day. It is a thin client: it talks directly to the Azure DevOps API, and Azure DevOps stays the source of truth. It runs inside Azure DevOps as a private extension under Boards, and also on its own with a PAT.

## Why

I'm frustrated with the Azure DevOps UI.

## Who it's for

Me, for now. If other people are enthusiastic, it would be nice if they could use it eventually, but that is not needed now.

Colleagues get it as the private extension, without a PAT, once an organization admin has installed it (D84).

## What it covers

| Area | Today |
|---|---|
| Delivery plan | It annoys me: Azure DevOps' plan is "literally unusable how it works. Very unfriendly and doesn't snap" |
| Editing stories | The edit dialog annoys me |
| Backlog with its three layers | I work in it a lot, and it annoys me |
| Sprint board and sprint backlog | Needs covering |
| Sprint capacity | Needs covering |
| Sprint burndown trend | Needs covering |

## Build order

1. The backlog with its three layers. From there I can organize items.
2. Editing items.
3. The other areas.

## How we plan today

We plan in Miro: sprints are columns, and Features and Epics are simple coloured bars across them. Per sprint, each bar gets a percentage for how much of our time we want to spend on it. The plan should work like that: by sprint by default, with dates possible too, and with milestones. It doesn't need effort, dependencies or rows per Epic.

## What it doesn't cover

- The rest of Azure DevOps, because I don't use it.
- A cross-team view. It is not needed.
- Keyboard-first design. It is not a focus.

## Open questions

- What exactly annoys me in each area? They all annoy me, and the specifics should be written down from real use.
