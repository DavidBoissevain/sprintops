// Copy this file to src/config.ts and fill in your own values.
// src/config.ts is git-ignored, because it names your organization.
// Project and team are only the starting team: the switcher at the top of the
// sidebar picks another, and the browser remembers it.
export const connection = {
  organization: 'your-organization',
  project: 'your-project',
  team: 'your-team',
}

export type Connection = typeof connection
