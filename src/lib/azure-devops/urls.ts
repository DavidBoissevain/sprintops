// The hosts the client calls. A new host needs to be here and in the CSP's connect-src.
const apiOrigins = ['https://dev.azure.com', 'https://analytics.dev.azure.com', 'https://vssps.dev.azure.com']

function parseUrl(url: string) {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

// The organization can differ in case: real URLs use the display spelling.
function isInOrganization(parsed: URL, organization: string) {
  const [firstSegment] = parsed.pathname.split('/').filter(Boolean)
  return !parsed.username && !parsed.password && firstSegment?.toLowerCase() === encodeURIComponent(organization).toLowerCase()
}

// Every request must pass this before it gets the token. A project or team named
// '..' would otherwise lead the URL out of the organization, because the browser
// resolves dot segments, even encoded ones.
export function isOrganizationUrl(url: string, organization: string) {
  const parsed = parseUrl(url)
  return !!parsed && apiOrigins.includes(parsed.origin) && isInOrganization(parsed, organization)
}

// A URL from work item HTML must pass this before it gets the token.
function isOrganizationApiUrl(url: string, organization: string, pathPart: string) {
  const parsed = parseUrl(url)
  return (
    !!parsed &&
    parsed.origin === 'https://dev.azure.com' &&
    isInOrganization(parsed, organization) &&
    parsed.pathname.includes(pathPart)
  )
}

// Work item HTML is untrusted, so an image URL must pass this before it gets the PAT.
export const isAttachmentUrl = (url: string, organization: string) =>
  isOrganizationApiUrl(url, organization, '/_apis/wit/attachments/')

const avatarPath = /\/_apis\/GraphProfile\/MemberAvatars\/([a-z]+\.[A-Za-z0-9+=_-]+)$/

// The person's descriptor, such as "aad.Nm…", from the `imageUrl` Azure DevOps sends
// with each identity. That URL itself can't be read from a browser (CORS), so the
// photo comes from the Graph avatars API instead.
export function avatarDescriptor(imageUrl: string, organization: string) {
  if (!isOrganizationApiUrl(imageUrl, organization, '/_apis/GraphProfile/MemberAvatars/')) return undefined
  return avatarPath.exec(new URL(imageUrl).pathname)?.[1]
}
