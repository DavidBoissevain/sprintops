# The Azure DevOps extension

SprintWorks has two builds of the same app:

- **Standalone:** `pnpm dev` or `pnpm build`. Runs in its own browser tab and signs in with a PAT.
- **Extension:** `pnpm build:extension`. Runs inside Azure DevOps as **SprintWorks** under Boards, and Azure DevOps signs you in.

The decision and its background are D84 in `TECHNICAL.md`, which is local only. This file covers how to release, share and test it.

## What's where

| Path | What |
|---|---|
| `vss-extension.json` | The manifest: publisher `sprintworks`, extension ID `boards`, the hub under Boards, the scopes and the version |
| `images/extension-icon.png` | The Marketplace icon, made from `public/favicon.svg` |
| `images/hub-icon-light.png`, `images/hub-icon-dark.png` | The icon next to SprintWorks in the Boards menu: the logo in black at 90% opacity like the native icons, and in white for the dark theme. 64×64, drawn on a 16-unit grid so it stays sharp at the 16 px Azure DevOps shows |
| `src/lib/host.ts` | Start-up inside Azure DevOps: SDK handshake, organization, project and team, hash sync |
| `src/lib/extension-data.ts` | The extension's own storage in Azure DevOps, which holds each team's delivery plan layout |
| `src/lib/token-provider.ts` | `ExtensionTokenProvider`, which sends the token the SDK gives |
| `dist-extension/`, `release/` | Build output and `.vsix` files, both git-ignored |

The private extension is **not public**. It's only visible to organizations it's shared with.

## Release a new version

GitHub builds every release, not your own machine, so anyone can check that the `.vsix` on the Marketplace came from this repository (`SECURITY.md`).

1. Raise `version` in `vss-extension.json`, for example from `0.1.13` to `0.1.14`, and commit it on `main`.
2. Tag that commit with the same version and push both:
   ```sh
   git tag v0.1.14
   git push origin main v0.1.14
   ```
3. The Release workflow (`.github/workflows/release.yml`) checks the tag matches the version, runs lint and the tests, builds `sprintworks.boards-<version>.vsix`, and publishes it as a GitHub release with `SHA256SUMS.txt` and a signed attestation. Follow it under **Actions** on GitHub.
4. Download the `.vsix` from that release. Before uploading, you can check it was built there:
   ```sh
   gh attestation verify sprintworks.boards-0.1.14.vsix --repo DavidBoissevain/sprintops
   ```
5. On the Marketplace publisher page (`marketplace.visualstudio.com/manage/publishers/sprintworks`), open **⋯ → Update** on SprintWorks and choose that `.vsix`.
6. Every organization that has it installed gets the new version within a few minutes. Reload the Boards page to see it.

`pnpm package:extension` builds the same `.vsix` locally, for trying a package. Don't upload a local one.

**Keep the scopes the same.** A version with the same scopes updates without anyone's approval. A version that changes `scopes` waits at "Pending review" in every organization until a Project Collection Administrator approves the new scopes. Until then, people keep the old version.

**Don't delete the extension to start over.** The Marketplace keeps a deleted extension's ID: uploading it again says "already exists", and updating it says "doesn't exist". That's why the ID is `boards` and not `sprintworks`.

## Share with an organization and install

1. **Share:** on the publisher page, open **⋯ → Share/Unshare** on SprintWorks and add the organization's name (the part after `dev.azure.com/`).
2. **Install:** in that organization, go to **Organization settings → Extensions → Shared → SprintWorks → Install**, and approve the scopes. Only a Project Collection Administrator can do this, or someone they gave **Manage** under **Extensions → Security**.
3. **Open:** go to **Boards → SprintWorks** inside a project.

## Test organization

A test organization of your own lets you try a version before anyone else sees it.

1. Create an Azure DevOps organization with a personal Microsoft account (`aex.dev.azure.com/me` → **Create new organization**). Azure DevOps asks for an Azure subscription to link it to. **Free Trial** works, and Azure DevOps costs nothing for up to 5 users.
2. Create a project with the **Scrum** process.
3. Give the sprints dates under **Project settings → Boards → Team configuration → Iterations**. Without dates, the delivery plan has nothing to plan against.
4. Share the extension with this organization and install it, as above.

### Where a new project differs
A new project behaves differently from one that's been used for years. SprintWorks handles both cases below.

- **Root-relative default iteration:** a team whose default iteration is `@currentIteration` gets it from `teamsettings` as `\Sprint 1`, relative to the root. A work item needs `<project>\Sprint 1`.
- **Taskboard never customized:** Azure DevOps refuses the tasks' column positions (`TaskboardColumnNotCustomizedException`). Each column is then exactly one state.

## Debugging inside Azure DevOps

- Error messages in SprintWorks show Azure DevOps' own reason, such as `TF401347: …`.
- For more detail, press F12 in the Azure DevOps tab and open the **Network** tab. Type `status-code:400` in the filter, repeat the action, and click the request. The **Response** has a `message`.
- Ignore the "Permissions policy violation" lines in the Console. They come from Azure DevOps itself.

## Marketplace rules

- **No SVG files:** a package with SVG files is refused. The extension build leaves `favicon.svg` and `icons.svg` out (`extensionWithoutSvg` in `vite.config.ts`).
- **Font warning:** `tfx` warns that it can't determine the content type of `.woff2` files. That's only a warning, and the fonts load.
- **Publisher domain:** a domain on the publisher must answer directly. An address that redirects (such as `www.` to the bare domain) is "could not be reached".

## Not in it yet

- Personal settings, such as columns, in the Extension Data Service, so they follow you to another browser. The team's delivery plan layout is already there.
- Full-screen mode.
- A dev extension that loads `pnpm dev` from localhost inside Azure DevOps.
