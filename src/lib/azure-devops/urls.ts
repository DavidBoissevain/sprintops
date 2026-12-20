// A URL must pass this before it gets the PAT. The organization can differ in
// case: real URLs use the display spelling.
function isOrganizationApiUrl(url: string, organization: string, pathPart: string) {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }

  const [firstSegment] = parsed.pathname.split('/').filter(Boolean)
  return (
    parsed.origin === 'https://dev.azure.com' &&
    !parsed.username &&
    !parsed.password &&
    firstSegment?.toLowerCase() === organization.toLowerCase() &&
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
