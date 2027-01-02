import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AzureDevOpsError, createClient, avatarDescriptor, isAttachmentUrl, isOrganizationUrl } from '../../lib/azure-devops.ts'

const organization = 'contoso'
const attachmentPath = '_apis/wit/attachments/0f1e2d3c?fileName=image.png'
const attachment = `https://dev.azure.com/Contoso/project-guid/${attachmentPath}`
const avatarPath = '_apis/GraphProfile/MemberAvatars/aad.ZmFrZS1kZXNjcmlwdG9y'
const avatar = `https://dev.azure.com/Contoso/${avatarPath}`

describe('isAttachmentUrl', () => {
  it('accepts an attachment in the organization, in any case', () => {
    expect(isAttachmentUrl(attachment, organization)).toBe(true)
  })

  it.each([
    ['plain http', `http://dev.azure.com/contoso/project/${attachmentPath}`],
    ['a lookalike host', `https://dev.azure.com.evil.test/contoso/project/${attachmentPath}`],
    ['another host', `https://evil.test/contoso/project/${attachmentPath}`],
    ['credentials before the host', `https://dev.azure.com@evil.test/contoso/project/${attachmentPath}`],
    ['credentials on the real host', `https://user:secret@dev.azure.com/contoso/project/${attachmentPath}`],
    ['another organization', `https://dev.azure.com/other/project/${attachmentPath}`],
    ['another port', `https://dev.azure.com:8443/contoso/project/${attachmentPath}`],
    ['a path that climbs out', 'https://dev.azure.com/contoso/_apis/wit/attachments/../../../other/api'],
    ['an encoded climb out', 'https://dev.azure.com/contoso/_apis/wit/attachments/%2e%2e/%2e%2e/other'],
    ['another API', 'https://dev.azure.com/contoso/project/_apis/wit/workitems/1'],
    ['a relative URL', `/contoso/project/${attachmentPath}`],
    ['an empty string', ''],
  ])('rejects %s', (_name, url) => {
    expect(isAttachmentUrl(url, organization)).toBe(false)
  })
})

describe('isOrganizationUrl', () => {
  it.each([
    ['the organization, in any case', 'https://dev.azure.com/Contoso/Project/_apis/wit/workitems/1'],
    ['the identities host', 'https://vssps.dev.azure.com/contoso/_apis/graph/descriptors/x'],
    ['the Analytics host', 'https://analytics.dev.azure.com/contoso/Project/_odata/v4.0-preview/WorkItemSnapshot'],
  ])('accepts %s', (_name, url) => {
    expect(isOrganizationUrl(url, organization)).toBe(true)
  })

  it.each([
    ['plain http', 'http://dev.azure.com/contoso/Project/_apis'],
    ['a lookalike host', 'https://dev.azure.com.evil.test/contoso/Project/_apis'],
    ['another host', 'https://evil.test/contoso/Project/_apis'],
    ['Analytics in another organization', 'https://analytics.dev.azure.com/other/Project/_odata/v4.0-preview/WorkItemSnapshot'],
    ['credentials before the host', 'https://dev.azure.com@evil.test/contoso/Project/_apis'],
    ['credentials on the real host', 'https://user:secret@dev.azure.com/contoso/Project/_apis'],
    ['another organization', 'https://dev.azure.com/other/Project/_apis'],
    ['a project that climbs out', 'https://dev.azure.com/contoso/../other/_apis'],
    ['an encoded climb out', 'https://dev.azure.com/contoso/%2E%2E/other/_apis'],
    ['a relative URL', '/contoso/Project/_apis'],
    ['an empty string', ''],
  ])('rejects %s', (_name, url) => {
    expect(isOrganizationUrl(url, organization)).toBe(false)
  })
})

describe('a request outside the organization', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('never calls out for a project named "..", which would leave the organization', async () => {
    const fetch = vi.fn(async () => Response.json({}))
    vi.stubGlobal('fetch', fetch)
    const client = createClient(tokens, { organization, project: '..', team: 'other' })

    await expect(client.workItem(1)).rejects.toMatchObject({ status: 403 })

    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('burndownSnapshots', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("asks the project's Analytics for the team's open tasks per day, with quotes doubled", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ value: [] }))
    vi.stubGlobal('fetch', fetch)
    const client = createClient(tokens, { organization, project: 'Project', team: "Ops' team" })

    await client.burndownSnapshots("Project\\Sprint 'A'", ['Task', 'Bug'])

    const url = new URL(fetch.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe('https://analytics.dev.azure.com/contoso/Project/_odata/v4.0-preview/WorkItemSnapshot')
    expect(url.search).not.toContain('api-version')
    const apply = url.searchParams.get('$apply')
    expect(apply).toContain("Iteration/IterationPath eq 'Project\\Sprint ''A'''")
    expect(apply).toContain("Teams/any(t: t/TeamName eq 'Ops'' team')")
    expect(apply).toContain("(WorkItemType eq 'Task' or WorkItemType eq 'Bug')")
    expect(apply).toContain("StateCategory ne 'Completed' and StateCategory ne 'Removed'")
    expect(apply).toContain('/groupby((DateSK), aggregate(RemainingWork with sum as Remaining))')
  })
})

describe('avatarDescriptor', () => {
  it('reads the descriptor from a photo URL in the organization, in any case', () => {
    expect(avatarDescriptor(avatar, organization)).toBe('aad.ZmFrZS1kZXNjcmlwdG9y')
  })

  it.each([
    ['plain http', `http://dev.azure.com/contoso/${avatarPath}`],
    ['a lookalike host', `https://dev.azure.com.evil.test/contoso/${avatarPath}`],
    ['credentials before the host', `https://dev.azure.com@evil.test/contoso/${avatarPath}`],
    ['credentials on the real host', `https://user:secret@dev.azure.com/contoso/${avatarPath}`],
    ['another organization', `https://dev.azure.com/other/${avatarPath}`],
    ['a path that climbs out', 'https://dev.azure.com/contoso/_apis/GraphProfile/MemberAvatars/../../../other/api'],
    ['an attachment', attachment],
    ['more path after the descriptor', `https://dev.azure.com/contoso/${avatarPath}/extra`],
    ['an encoded slash in the descriptor', 'https://dev.azure.com/contoso/_apis/GraphProfile/MemberAvatars/aad.x%2F..%2Fother'],
    ['an empty string', ''],
  ])('rejects %s', (_name, url) => {
    expect(avatarDescriptor(url, organization)).toBeUndefined()
  })
})

describe('errors', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }
  const client = createClient(tokens, { organization, project: 'Project', team: 'Team' })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("keeps the server's message as the detail", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ message: 'TF401320: Rule Error for field Effort' }, { status: 400 })))

    const error = await client.updateWorkItem(1, []).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(AzureDevOpsError)
    expect(error).toMatchObject({ status: 400, detail: 'TF401320: Rule Error for field Effort' })
  })

  it('has no detail when the body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Bad gateway', { status: 502 })))

    await expect(client.workItem(1)).rejects.toMatchObject({ status: 502, detail: undefined })
  })
})

describe('addComment', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }
  const client = createClient(tokens, { organization, project: 'Project', team: 'Team' })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('posts the text as HTML', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ id: 5 }))
    vi.stubGlobal('fetch', fetch)

    await client.addComment(1, '<p>Hi</p>')

    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://dev.azure.com/contoso/Project/_apis/wit/workItems/1/comments?format=html&api-version=7.1-preview.4')
    expect(init).toMatchObject({ method: 'POST', body: '{"text":"<p>Hi</p>"}' })
  })

  it('is never sent twice, as the first may have arrived', async () => {
    const fetch = vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', fetch)

    await expect(client.addComment(1, '<p>Hi</p>')).rejects.toThrow(TypeError)
    expect(fetch).toHaveBeenCalledOnce()
  })
})

describe('updateComment and deleteComment', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }
  const client = createClient(tokens, { organization, project: 'Project', team: 'Team' })
  const comment = 'https://dev.azure.com/contoso/Project/_apis/wit/workItems/1/comments/5'

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the new text as HTML', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ id: 5 }))
    vi.stubGlobal('fetch', fetch)
    await client.updateComment(1, 5, '<p>Hi</p>')

    expect(fetch).toHaveBeenCalledExactlyOnceWith(`${comment}?format=html&api-version=7.1-preview.4`, expect.objectContaining({ method: 'PATCH', body: '{"text":"<p>Hi</p>"}' }))
  })

  it('deletes, and takes an answer without a body', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)

    await expect(client.deleteComment(1, 5)).resolves.toBeUndefined()
    expect(fetch).toHaveBeenCalledExactlyOnceWith(`${comment}?api-version=7.1-preview.4`, expect.objectContaining({ method: 'DELETE' }))
  })

  it('never sends either twice', async () => {
    const fetch = vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', fetch)

    await expect(client.updateComment(1, 5, '<p>Hi</p>')).rejects.toThrow(TypeError)
    await expect(client.deleteComment(1, 5)).rejects.toThrow(TypeError)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('attachment', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }
  const client = createClient(tokens, { organization, project: 'Project', team: 'Team' })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the token for a real attachment', async () => {
    const fetch = vi.fn(async () => new Response('image'))
    vi.stubGlobal('fetch', fetch)

    await client.attachment(attachment)

    expect(fetch).toHaveBeenCalledWith(attachment, expect.objectContaining({ credentials: 'omit' }))
  })

  it('repeats the read after a reset connection', async () => {
    const fetch = vi.fn<() => Promise<Response>>().mockRejectedValueOnce(new TypeError('reset')).mockResolvedValue(new Response('image'))
    vi.stubGlobal('fetch', fetch)

    await client.attachment(attachment)

    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('never calls out for another URL, so the token cannot leak', async () => {
    const fetch = vi.fn(async () => new Response('image'))
    vi.stubGlobal('fetch', fetch)

    await expect(client.attachment('https://evil.test/image.png')).rejects.toBeInstanceOf(AzureDevOpsError)

    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('uploadAttachment', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }
  const client = createClient(tokens, { organization, project: 'Project', team: 'Team' })
  const file = new File(['content'], 'Één & twee #3.txt', { type: 'text/html' })

  // Stands in for the browser's: a test answers the request itself.
  class FakeRequest {
    static sent: FakeRequest[] = []
    method = ''
    url = ''
    body: unknown
    headers: Record<string, string> = {}
    status = 0
    responseText = ''
    upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {}
    onload?: () => void
    onerror?: () => void
    onabort?: () => void
    onloadend?: () => void
    open(method: string, url: string) {
      Object.assign(this, { method, url })
    }
    setRequestHeader(name: string, value: string) {
      this.headers[name] = value
    }
    send(body: unknown) {
      this.body = body
      FakeRequest.sent.push(this)
    }
    abort() {
      this.onabort?.()
      this.onloadend?.()
    }
    answer(status: number, body: unknown) {
      Object.assign(this, { status, responseText: JSON.stringify(body) })
      this.onload?.()
      this.onloadend?.()
    }
  }
  const sent = () => vi.waitFor(() => FakeRequest.sent[0] ?? expect.fail('nothing was sent'))

  beforeEach(() => {
    FakeRequest.sent = []
    vi.stubGlobal('XMLHttpRequest', FakeRequest)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('posts the file with the token and its encoded name, and tells how far it is', async () => {
    const onProgress = vi.fn()
    const uploaded = client.uploadAttachment(file, { onProgress })
    const request = await sent()
    request.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 })
    request.answer(201, { id: 'a', url: attachment })

    await expect(uploaded).resolves.toEqual({ id: 'a', url: attachment })
    expect(request.method).toBe('POST')
    expect(request.url).toBe('https://dev.azure.com/contoso/Project/_apis/wit/attachments?fileName=%C3%89%C3%A9n%20%26%20twee%20%233.txt&api-version=7.1')
    expect(request.headers).toMatchObject({ Authorization: 'Basic secret', 'Content-Type': 'application/octet-stream' })
    expect(request.body).toBe(file)
    expect(onProgress).toHaveBeenCalledExactlyOnceWith(0.25)
  })

  it("gives the server's reason when it refuses the file", async () => {
    const uploaded = client.uploadAttachment(file)
    ;(await sent()).answer(400, { message: 'Too large' })

    await expect(uploaded).rejects.toMatchObject({ status: 400, detail: 'Too large' })
  })

  it('fails with a TypeError when the connection breaks off, and sends nothing again', async () => {
    const uploaded = client.uploadAttachment(file)
    ;(await sent()).onerror?.()

    await expect(uploaded).rejects.toBeInstanceOf(TypeError)
    expect(FakeRequest.sent).toHaveLength(1)
  })

  it('can be cancelled', async () => {
    const controller = new AbortController()
    const uploaded = client.uploadAttachment(file, { signal: controller.signal })
    await sent()
    controller.abort()

    await expect(uploaded).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('never sends the token out of the organization', async () => {
    const outside = createClient(tokens, { organization, project: '..', team: 'Team' })

    await expect(outside.uploadAttachment(file)).rejects.toBeInstanceOf(AzureDevOpsError)
    expect(FakeRequest.sent).toHaveLength(0)
  })
})

describe('avatar', () => {
  const tokens = { getAuthorization: async () => 'Basic secret', clear: () => undefined }
  const client = createClient(tokens, { organization, project: 'Project', team: 'Team' })
  const graphAvatar = (isAutoGenerated: boolean) => Response.json({ isAutoGenerated, size: 'medium', value: btoa('png bytes') })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks the Graph avatars API for the person in the photo URL', async () => {
    const fetch = vi.fn(async () => graphAvatar(false))
    vi.stubGlobal('fetch', fetch)

    const photo = await client.avatar(avatar)

    expect(fetch).toHaveBeenCalledWith(
      'https://vssps.dev.azure.com/contoso/_apis/graph/Subjects/aad.ZmFrZS1kZXNjcmlwdG9y/avatars?size=medium&format=png&api-version=7.1-preview.1',
      expect.objectContaining({ credentials: 'omit' }),
    )
    expect(photo?.type).toBe('image/png')
    expect(await photo?.text()).toBe('png bytes')
  })

  it('asks for JSON, so it can tell a generated photo from a real one', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => graphAvatar(false))
    vi.stubGlobal('fetch', fetch)

    await client.avatar(avatar)

    expect(fetch.mock.calls[0][1].headers).toMatchObject({ Accept: 'application/json', Authorization: 'Basic secret' })
  })

  it('takes the photo as it is when it comes back as an image', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('png bytes', { headers: { 'Content-Type': 'image/png' } })))

    const photo = await client.avatar(avatar)

    expect(await photo?.text()).toBe('png bytes')
  })

  it('has no photo when Azure DevOps only generated initials', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => graphAvatar(true)))

    expect(await client.avatar(avatar)).toBeUndefined()
  })

  it('never calls out for another URL, so the token cannot leak', async () => {
    const fetch = vi.fn(async () => graphAvatar(false))
    vi.stubGlobal('fetch', fetch)

    await expect(client.avatar('https://evil.test/photo.png')).rejects.toBeInstanceOf(AzureDevOpsError)

    expect(fetch).not.toHaveBeenCalled()
  })
})
