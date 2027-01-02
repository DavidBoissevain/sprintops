# Security

This page is for the Azure DevOps administrators and security reviewers who decide whether to install SprintWorks and approve its scopes. It describes what the extension can do, what keeps it in bounds, and what you still have to trust.

## Summary

- SprintWorks has no server. The browser talks to Azure DevOps directly, and no data goes anywhere else.
- It acts as the signed-in user, within its scopes. It can't do anything that person can't already do in Azure DevOps.
- What you trust beyond Azure DevOps is the code itself and whoever publishes new versions. The source is public, so you can review it, or build and publish it yourself (see [Updates](#updates)).

## Where it runs

The extension is a static web page: HTML, JavaScript, CSS and fonts. The Marketplace serves it from its own domain, and Azure DevOps shows it in an iframe under **Boards → SprintWorks**. Because that domain is separate from `dev.azure.com`, the page can't read Azure DevOps' cookies, its pages or other extensions. It talks to Azure DevOps through the extension SDK and the REST APIs.

## Sign-in and token

SprintWorks never asks for a password or a personal access token. The extension SDK gives it a token for the signed-in user. That token only allows what the scopes below allow, and never more than the user's own permissions. Every change appears in Azure DevOps under that user's name, in work item history and audit logs, exactly as if they had made it in Azure DevOps.

The token is kept in memory only, is fetched again from the SDK for each request, and is sent only to Azure DevOps (see [Network](#network)).

## Scopes

| Scope | What SprintWorks uses it for |
|---|---|
| `vso.work_write` | Read and change work items and their attachments, sprints, team settings, capacity and delivery plans. This is the main purpose of the app. |
| `vso.project` | List the projects and teams you can open. |
| `vso.analytics` | The sprint burndown, read from Analytics. |
| `vso.graph` | People's names and photos. |
| `vso.extension.data_write` | The layout of the delivery plan, which a team shares (see [Data in Azure DevOps](#data-in-azure-devops)). It only allows reading and writing SprintWorks' own storage in Azure DevOps, not your work items or anything else. |

## Network

The page sets a strict Content Security Policy:

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:;
font-src 'self'; connect-src https://dev.azure.com https://analytics.dev.azure.com
https://vssps.dev.azure.com; base-uri 'none'; form-action 'none'
```

This means:
- It runs only its own scripts. No inline scripts, no `eval`, and no third-party code loaded at run time.
- It can only connect to the three Azure DevOps hosts above. There is no telemetry, analytics or error reporting to anyone else.
- It loads no remote images, so an image can't carry data out either. Images in work items are loaded through the Azure DevOps API and shown as local blobs.

On top of the CSP, every request is checked before the token is added. It must go to one of those hosts and stay inside your organization. A URL that comes from work item content gets the token only if it is an attachment in your organization.

## Work item content

Descriptions and comments can contain HTML that anyone with write access wrote, so SprintWorks treats them as untrusted. It cleans them with [DOMPurify](https://github.com/cure53/DOMPurify) using a short list of allowed tags and attributes, and removes scripts, event handlers, inline styles and links with unsafe schemes such as `javascript:`. Links open in a new tab without access to the page. If something gets past the sanitizer, the CSP still blocks scripts.

Attachments are untrusted too. SprintWorks shows only bitmap images, such as PNG and JPEG, and never opens another file, such as HTML, SVG or PDF: it only saves it to your computer. Removing an attachment takes it off the work item, but Azure DevOps keeps the file. The same goes for an image you remove from a text, or add and then cancel.

## Data in the browser

Data from Azure DevOps stays in the page's memory while it's open. The browser's local storage holds only preferences:
- the last project and team
- column and layout settings
- from versions before the delivery plan was shared: its rows, colours, percentages and choice of milestones, keyed by work item ID

No work item titles or content, and no token.

## Data in Azure DevOps

SprintWorks has no database of its own. It keeps the layout of each team's delivery plan in the Extension Data Service, Azure DevOps' storage for extensions. There is one document per team, under the team's ID, with:
- the row, colour and percentages per sprint of each Epic and Feature, keyed by work item ID
- the ID of the Delivery Plan whose milestones show

It holds no titles, content or names of people. The storage is shared by the whole organization and has no permissions per team, so don't treat a plan's layout as private to the team. SprintWorks reaches it through Azure DevOps' own page, with the extension SDK.

## Changes to your data

- SprintWorks writes only when the user does something, such as an edit, a move or a delete. The one exception is a team's first shared delivery plan: opening it stores the layout this browser had from before plans were shared. A failed write is never retried. The page reloads to show what Azure DevOps saved.
- Deleted work items go to the Azure DevOps recycle bin and can be restored there.
- Other changes, such as deleting a sprint, take effect in Azure DevOps exactly as they would in Azure DevOps' own settings.

## Updates

- GitHub Actions builds every version from a tagged commit in this repository, not on anyone's own machine. Each [release](https://github.com/DavidBoissevain/sprintworks/releases) has the `.vsix`, its SHA-256 and a signed attestation of the commit and workflow that built it. You can check a `.vsix` with `gh attestation verify <file> --repo DavidBoissevain/sprintworks`. Versions up to 0.1.17 were built before this repository was renamed, so check those with `--repo DavidBoissevain/sprintops`.
- The maintainer uploads that `.vsix` to the Marketplace by hand. The publisher's Microsoft account and the GitHub account are both protected by multi-factor authentication with a passkey.
- A version with the same scopes reaches every organization that installed SprintWorks within minutes, without an administrator approving it. That's how all Azure DevOps extensions work.
- A version with different scopes waits at "Pending review" until a Project Collection Administrator approves it. Until then, users keep the old version.

So between scope changes, you trust the publisher's account and release process. If that isn't enough for your organization, the code is public under FSL-1.1-MIT ([LICENSE.md](LICENSE.md)), which allows internal use. You can review it, build it and publish it as a private extension under your own publisher. Then nobody outside your organization can change what runs. [EXTENSION.md](EXTENSION.md) describes the build and the upload.

## Dependencies

- The code that runs in the browser includes open-source packages, such as React, TanStack Query and Router, Tiptap, Base UI, DOMPurify and date-fns. They are bundled into the extension at build time, and nothing is loaded from a CDN.
- The exact version of each package is fixed in `pnpm-lock.yaml`.
- To lower the risk of a hijacked package release, the build:
  - refuses any package version published less than 7 days ago, since most hijacked releases are found and pulled within that time
  - gives packages no install permissions unless they are listed in `pnpm-workspace.yaml`, so their install scripts don't run
- Dependabot reports known vulnerable or malicious packages and opens pull requests with fixes. CI typechecks, tests and builds every pull request.
- Node.js is used only to build the extension and never runs inside Azure DevOps.

## Running it locally

This section doesn't apply to the extension. For development, or to host it locally for your own use, SprintWorks can also run outside Azure DevOps, signed in with a personal access token. That token is kept in the browser's local storage. Create the token for your organization only, with Work Items (Read & write), Analytics (Read) and Project and Team (Read), and a short expiry.

## Reporting a vulnerability

Please report security problems privately through GitHub: **Security → Report a vulnerability** on this repository. Don't open a public issue. Only the latest version on the Marketplace is supported, because installed extensions update to it automatically.
