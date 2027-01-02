<p align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="">
</p>

<h1 align="center">SprintWorks for DevOps</h1>

<p align="center">
  A faster, friendlier UI for the parts of Azure Boards you use every day.
</p>

<p align="center">
  <a href="https://github.com/DavidBoissevain/sprintworks/actions/workflows/ci.yml"><img src="https://github.com/DavidBoissevain/sprintworks/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-FSL--1.1--MIT-blue" alt="License: FSL-1.1-MIT"></a>
</p>

---

SprintWorks is a thin client over Azure DevOps. It talks straight to the Azure DevOps REST API from your browser, and Azure DevOps stays the only source of truth: there is no server, no database and no copy of your data anywhere else.

It runs inside Azure DevOps as an extension, under **Boards → SprintWorks**. Azure DevOps signs you in.

## What's in it

### Backlog
Epics, Features and backlog items in one tree.
- Drag rows to reorder them or move them to another parent.
- Select several rows and right-click to change their state, assignee, effort or sprint at once.
- A filter bar like the one in Azure DevOps, and columns you can pick, order and resize.
- Add a child item in place, and delete items to the Azure DevOps recycle bin.
- **Ctrl+Z** undoes edits, moves, sprint moves, deletes and changes to bars on the delivery plan.

### Item dialog
Edit a work item without leaving the page: title and fields inline, a rich-text description, comments with @mentions, and attachments. Paste or drop images into the description and comments, and resize them there. Edit and delete your own comments. Drop files on the dialog to attach them, open images in place, download the rest, and undo a removal.

### Taskboard
A sprint in four tabs:
- **Board:** the team's columns with a row per backlog item. Drag cards between columns, change state, assignee and remaining work on the card, type a new task in place, or make a "do" task for every item at once.
- **List:** the sprint's items with their tasks under them. Drag to set the order.
- **Capacity:** a row per person and a column per working day. Click or drag to mark days off, for one person or the whole team.
- **Burndown:** the sprint's remaining work over time, from Azure DevOps Analytics.

### Delivery plan
Epics and Features as bars across the team's sprints.
- Drag a bar to move or resize it, snapping to whole sprints or to days.
- Draw a box over the empty plan to select several bars, then move, colour or remove them together.
- Hold the scroll wheel and drag to pan. Zoom in and out with the buttons, or with Ctrl+scroll over the plan.
- Choose in Settings how much colour the bars show: an edge, a tint or a solid fill.
- Give each bar a share of the team's time per sprint, and add milestones. Hide the percentages with the button at the top right, which gives long titles a second line.
- An Epic or Feature that lacks a Start or Target date uses the start or end of its sprint instead. Those without dates or a sprint wait in the tray.
- Finished Epics and Features stay visible in the sprints they were in, but can't be moved.
- Drag Features from the tray onto the plan to give them dates, or back to clear their dates and sprint.
- Add new Epics and Features from the tray. Collapse it to a narrow bar with the arrow at its top left.

Moving and resizing bars writes only Start and Target dates to Azure DevOps. Taking a bar off the plan clears those dates, and its sprint. Rows, colours, percentages and the choice of milestones are shared with your team inside Azure DevOps.

### Sprints
- Create several sprints back to back, with a preview first.
- Rename, re-date and delete them.
- Tick which team uses which sprint.

And around it: a project overview, a team switcher, light and dark themes, and an address for every page so you can bookmark it or open it in a new tab.

### What it leaves out
SprintWorks sticks to the areas above and leaves the rest of Azure DevOps to Azure DevOps. It shows one team at a time, without a cross-team view, and keyboard-first design is not a focus.

## Security in short

- No backend. The browser talks only to `dev.azure.com`, `analytics.dev.azure.com` and `vssps.dev.azure.com`, enforced by a strict Content Security Policy.
- No telemetry, no third-party scripts, nothing loaded from a CDN.
- It acts as the signed-in user and can't do anything they can't already do.
- Work item HTML is sanitized with DOMPurify, and images load through the API, never from arbitrary URLs.
- Releases are built by GitHub Actions from a tag, with a SHA-256 and a signed attestation.

[SECURITY.md](SECURITY.md) covers the scopes, the network rules and how to report a vulnerability. It's written for the administrators who decide whether to install the extension.

## Installing it

Get it from the [Marketplace](https://marketplace.visualstudio.com/items?itemName=sprintworks.boards), as a preview. A Project Collection Administrator has to install it. It needs Azure DevOps Services (the cloud version), not Azure DevOps Server. Once installed, open **Boards → SprintWorks** in any project. [EXTENSION.md](EXTENSION.md) explains how it's released, shared and installed, and how to try it in a test organization of your own.

Because the code is public, you can also build the extension yourself and publish it under your own publisher. Then nobody outside your organization can change what runs.

## Development

You need Node.js 26 and pnpm (the version is pinned in `packageManager` in [package.json](package.json)).

```sh
git clone https://github.com/DavidBoissevain/sprintworks.git
cd sprintworks
cp src/config.example.ts src/config.ts   # then fill in your organization, project and team
pnpm install
pnpm dev                                 # http://localhost:5173
```

`src/config.ts` is git-ignored because it names your organization. Its project and team are only where the app starts: the switcher in the sidebar picks another.

### Running it locally
Outside Azure DevOps, the app signs in with a personal access token. This is meant for developing SprintWorks, but you can also host it locally and use it that way: `pnpm build`, then `pnpm preview`.

The app asks for the token when it opens. Create it for your organization only, with a short expiry and these scopes: Work Items (Read & write), Analytics (Read) and Project and Team (Read). The token is stored in your browser's local storage, and so is the layout of the delivery plan, which isn't shared with your team this way.

### Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on http://localhost:5173 |
| `pnpm build` | Typecheck, then a production build with the strict CSP |
| `pnpm preview` | Serve the production build |
| `pnpm build:extension` | The Azure DevOps extension build, into `dist-extension/` |
| `pnpm package:extension` | That build plus a local `.vsix` in `release/`, for trying out |
| `pnpm test` | All tests (Vitest). `pnpm test <path>` runs the matching files |
| `pnpm lint` | oxlint |

There is no formatter: match the existing style (single quotes, no semicolons) and check with `pnpm exec tsc -b` and `pnpm lint`. Tests never call Azure DevOps.

Installs are deliberately strict. pnpm refuses package versions less than 7 days old, and dependencies can't run install scripts unless they are listed in `pnpm-workspace.yaml`. If an install fails on a fresh release, wait or pick an older version; [SECURITY.md](SECURITY.md#dependencies) explains why.

### Built with
React, TypeScript, Vite, TanStack Query and Router, Tailwind CSS with shadcn/ui on Base UI, Pragmatic drag and drop, Tiptap, Recharts and DOMPurify.

### How the code is laid out

| Path | What |
|---|---|
| `src/lib/azure-devops.ts` | The one typed API client, built from one file per area in `src/lib/azure-devops/` |
| `src/lib/token-provider.ts` | Where every request gets its credentials: a PAT standalone, the SDK's token in the extension |
| `src/lib/host.ts` | Start-up, including the handshake with Azure DevOps in the extension |
| `src/pages/<page>/` | Each page, split into `*-api.ts` (calls), `*-logic.ts` (pure functions, most of the tests), `use-*.ts` (query hooks) and components |
| `src/components/` | Shared components; `ui/` is generated by shadcn |
| `src/tests/` | Tests, mirroring `src/` |

[CLAUDE.md](CLAUDE.md) goes deeper into the architecture and the rules the code follows. Comments in the code cite design decisions as `D1`, `D2` and so on, from design notes that aren't in this repository.

## License

[FSL-1.1-MIT](LICENSE.md). You can use, change and redistribute the code for any purpose except offering a competing product. Each version becomes MIT two years after its release.
