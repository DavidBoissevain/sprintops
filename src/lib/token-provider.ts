// Every Azure DevOps call gets its credentials here, so a different sign-in
// route only needs a new implementation of this interface (decision D5).
export interface TokenProvider {
  getAuthorization(): Promise<string | null>
  clear(): void
}

// Inside Azure DevOps the extension SDK hands out a token for the signed-in user,
// limited to the extension's scopes. It is asked for on every call, because the
// SDK renews it before it expires (D84).
export class ExtensionTokenProvider implements TokenProvider {
  private readonly getAccessToken: () => Promise<string>

  constructor(getAccessToken: () => Promise<string>) {
    this.getAccessToken = getAccessToken
  }

  async getAuthorization() {
    const token = await this.getAccessToken()
    return token ? `Bearer ${token}` : null
  }

  clear() {
    // Azure DevOps owns the sign-in, so there is nothing to clear.
  }
}

const storageKey = 'sprintops.pat'

export class PatTokenProvider implements TokenProvider {
  async getAuthorization() {
    const pat = this.read()
    return pat ? `Basic ${btoa(`:${pat}`)}` : null
  }

  hasToken() {
    return this.read() !== null
  }

  save(pat: string) {
    localStorage.setItem(storageKey, pat.trim())
  }

  clear() {
    try {
      localStorage.removeItem(storageKey)
    } catch {
      // Storage is unavailable, so there is nothing to clear.
    }
  }

  private read() {
    try {
      return localStorage.getItem(storageKey)
    } catch {
      return null
    }
  }
}
