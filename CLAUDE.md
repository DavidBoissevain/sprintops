# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

SprintWorks for DevOps (working name SprintOps) is a browser-only client over Azure DevOps. Read these first:

- `README.md`: scope ("What's in it"), and what is out of scope ("What it leaves out").
- `TECHNICAL.md`: decisions (`D1`, `D2`, …), verified Azure DevOps behaviour, the API map, the environment and the items that are safe to write to. Comments in the code cite these decision IDs.
- `STATE.md`: what is going on now, what is next and what waits for David. Update it when work is finished, released or stopped halfway.
- `EXTENSION.md`: how the Azure DevOps extension is released, shared and tested, and the Marketplace rules it follows. Read it before changing `vss-extension.json`, especially its scopes.

`TECHNICAL.md`, `STATE.md`, `spike/`, `src/config.ts` and `design/` are git-ignored because they name the organization or show its work, and the GitHub repo is public. Never copy organization, project, team or work item details (names, IDs, titles, sprint names) from them into tracked files. That includes this file, code comments, commit messages and tests: use made-up names such as `Fabrikam`.

The code is under FSL-1.1-MIT (`LICENSE.md`).

The current state, absent in a fresh clone:

@STATE.md

## Commands

The package manager is pnpm, at the version in `packageManager` in `package.json`. Its settings are in `pnpm-workspace.yaml`: it refuses versions less than 7 days old, and dependencies get no install permissions unless listed there. Don't weaken either to make an install pass; wait, or pick an older version. `SECURITY.md` explains why.

```sh
pnpm dev                      # http://localhost:5173; enter a PAT in the app
pnpm build                    # tsc -b, then vite build (adds the strict CSP)
pnpm preview                  # serve the build, with the CSP
pnpm build:extension          # the Azure DevOps extension build, into dist-extension/
pnpm package:extension        # that build plus a .vsix in release/, for trying locally; releases are built by GitHub from a tag (EXTENSION.md)
pnpm exec tsc -b              # typecheck only
pnpm lint                     # oxlint
pnpm test                     # vitest run, all tests
pnpm test taskboard-logic     # tests whose file path matches
pnpm test taskboard-logic -t "moves a task"   # one test by name
```

A fresh clone needs `src/config.ts`, copied from `src/config.example.ts`. The app doesn't read `.env.local`.

There is no formatter. Never run Prettier. Match the existing style by hand (single quotes, no semicolons, long lines are fine), then check with `tsc` and `oxlint`.

## Architecture

**No backend (D1, D3).** The browser calls `dev.azure.com`, `analytics.dev.azure.com` and `vssps.dev.azure.com` directly, and Azure DevOps is the only source of truth. The app has no data store of its own beyond `localStorage` preferences, the TanStack Query cache and, in the extension, one document per team in the Extension Data Service with the delivery plan's layout (D100: `src/lib/extension-data.ts`, `src/pages/plan/plan-store.ts`). Standalone keeps that layout in `localStorage`. The extension SDK drops `null` values on the way to Azure DevOps, so don't store any. `localStorage` keys keep the `sprintops.` prefix on purpose, because renaming them would wipe users' saved PAT and settings.

**Auth and the extension (D4, D5, D84).** Every request gets its credentials from the `TokenProvider` interface in `src/lib/token-provider.ts`. `PatTokenProvider` stores a PAT in `localStorage`; `ExtensionTokenProvider` sends the token the extension SDK gives. Don't read a token anywhere else. The build mode decides which: `--mode extension` runs inside Azure DevOps as an extension (`vss-extension.json`), everything else is standalone. `src/lib/host.ts` starts the session before the first render, and `getSession()` gives the token provider and the connection (organization, project, team): from Azure DevOps in the extension, from `src/config.ts` standalone. Don't import `connection` from `config.ts` elsewhere. In the extension the router uses hash history, synced to the Azure DevOps address.

**One API client.** `src/lib/azure-devops.ts` exports `createClient(tokens, connection)`, a small typed `fetch` client with every endpoint the app uses, and all the Azure DevOps response types. It builds the client from one file per area in `src/lib/azure-devops/`: `http.ts` (requests, errors, `retryOnReset`), `urls.ts` (checks a URL passes before it gets the PAT), and `projects`, `people`, `team-settings`, `work-items`, `taskboard`, `capacity`, `analytics` (OData on `analytics.dev.azure.com`, which takes no `api-version`), `iteration-nodes` and `plans`, each with its endpoints and their types. Add a new endpoint to its area's file. Import from `azure-devops.ts`, never from the area files. Rules from `TECHNICAL.md` it follows:
- Wrap reads in `retryOnReset` (this machine's connection to Azure DevOps sometimes resets). Never retry writes (D35). A failed write reloads to show what was saved.
- Work item HTML is untrusted. Sanitize it with DOMPurify (`pages/backlog/item-dialog/rich-text.ts`). Load images through `client.attachment` as blob URLs, so the PAT is never sent to a URL that came from work item HTML.
- `vite.config.ts` sets a strict CSP for the build only. A call to a new host needs that host in `connect-src`, or it works in `pnpm dev` and fails in the build. It also needs to be in `apiOrigins` in `urls.ts`: every request must pass `isOrganizationUrl` there, which keeps it inside the organization.

**Routing and the App shell.** `src/router.tsx` defines the routes (`/$project/$team/backlog`, `/taskboard`, `/taskboard/list`, `/taskboard/capacity`, `/taskboard/burndown`, `/plan`, `/sprints`, `/settings`, plus `/projects` for home). Routes have no components. `App.tsx` renders every page itself, reading the page from the matched route's `staticData`. `App` also owns the team's client (rebuilt when the team in the URL changes), the undo stack (`useUndo`; Ctrl+Z undoes edits, moves, sprint moves, deletes and drops on the delivery plan, D62, D98), the item dialogs and the backlog filter state.

**Each page uses the same layers.** These are in `src/pages/<page>/` and its subfolders:
- `*-api.ts`: loads and writes through the client. Functions take a narrow `Pick<AzureDevOpsClient, ...>` type (for example `TaskboardClient`), so tests can pass a fake with `vi.fn`.
- `*-logic.ts` and other plain `.ts` modules: pure functions for building trees and boards, applying moves and laying things out. Most of the tests are here.
- `use-*.ts`: TanStack Query hooks. Mutations update the cache optimistically in `onMutate`, show a toast (`lib/toasts.ts`) in `onError` and invalidate in `onSettled`.
- `*.tsx`: components.

The backlog is the oldest page. Other pages reuse its helpers: `backlog-api.ts`, `edit/bulk-edits.ts`, `edit/item-edits.ts` and `reasonOf`.

**Query keys.** Team-scoped keys include `client.teamKey`, for example `['backlog', ...client.teamKey]` and `taskboardKey(client, iterationId)`. Work item and comment keys don't, because work item IDs are unique across the organization. Each page's `*-api.ts` exports its key builder.

**UI.** Components in `src/components/ui/` are generated by shadcn (`components.json`, style `base-nova`, on Base UI), so add new ones with the shadcn CLI instead of writing them by hand. Shared app components are in `src/components/{layout,person,date,sprint}`. Drag and drop uses Atlassian Pragmatic drag and drop (D14), rich text uses Tiptap, and styling uses Tailwind v4 with tokens in `src/index.css`. `index.css` already gives every enabled button a pointer cursor, so don't add `cursor-pointer` to buttons.

**Tests.** Tests are in `src/tests/`, in folders that mirror `src/`. The default environment is node. A test that needs the DOM starts with `// @vitest-environment jsdom`. Tests never call Azure DevOps.

## Working rules

- Git: commit on `main` and push to `main`. Never make branches.
- Live writes to Azure DevOps (probes, spikes, manual checks) may only touch the test items listed under Environment in `TECHNICAL.md`. For UI or write changes, give David a short script to try on those items rather than driving the browser headless. Ask before running any Playwright or headless-browser check.
- `design/` holds standalone HTML mockups for comparing options. It's local only (git-ignored). Make new mockups there, not as hosted artifacts, and open each one in David's browser when it's done (`Start-Process <path>`).
- Product docs hold only what David decided. Put unknowns under open questions, and don't invent requirements.
