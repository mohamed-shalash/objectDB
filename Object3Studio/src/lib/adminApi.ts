import type { AccountDraft, Credentials, KnownUser, UserProfile } from '../types'
import { APP_CONFIG } from './config'
import { hmacHex } from './crypto'

export class AdminApiError extends Error {
  status: number
  code: string

  constructor(message: string, status = 0, code = 'RequestFailed') {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
    this.code = code
  }
}

interface UserResponse {
  accessKey: string
  secretKey: string
}

export interface CreateAccountResult {
  accessKey: string
  secretKey: string
  warnings: string[]
}

export async function signAdminRequest(
  credentials: Credentials,
  method: string,
  clockOffset = 0,
): Promise<string> {
  const timestamp = Math.floor((Date.now() + clockOffset) / 1000)
  const hmac = await hmacHex(credentials.secretKey, `${method.toUpperCase()}:${timestamp}`)
  return `${credentials.accessKey},${timestamp},${hmac}`
}

function parseAdminError(status: number, text: string): AdminApiError {
  try {
    const payload = JSON.parse(text) as { message?: string; error?: string }
    return new AdminApiError(
      payload.message || payload.error || `Admin request failed (HTTP ${status})`,
      status,
      payload.error || `HTTP_${status}`,
    )
  } catch {
    if (status === 0) {
      return new AdminApiError(
        'Cannot reach AdminAPI. Start it on port 8081 and try again.',
        0,
        'Unreachable',
      )
    }
    if (status === 500 && /ECONNREFUSED|proxy|error/i.test(text)) {
      return new AdminApiError(
        'Cannot reach AdminAPI. Start it on port 8081 and try again.',
        status,
        'Unreachable',
      )
    }
    return new AdminApiError(
      text.slice(0, 220) || `Admin request failed (HTTP ${status})`,
      status,
      `HTTP_${status}`,
    )
  }
}

async function adminFetch<T>(
  credentials: Credentials,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  clockOffset = 0,
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: await signAdminRequest(credentials, method, clockOffset),
    Accept: 'application/json',
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(`${APP_CONFIG.adminProxy}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new AdminApiError(
      'Cannot reach AdminAPI. Start it on port 8081 and try again.',
      0,
      'Unreachable',
    )
  }

  const text = await response.text()
  if (!response.ok) {
    throw parseAdminError(response.status, text)
  }
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as T
  }
}

export async function checkAdminHealth(
  timeoutMs = 4000,
): Promise<{ online: boolean; latency: number }> {
  const started = performance.now()
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${APP_CONFIG.adminProxy}/user/generateHmac`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessKey: 'admin', method: 'GET' }),
      signal: controller.signal,
    })
    return {
      online: [200, 400, 404, 405].includes(response.status),
      latency: Math.round(performance.now() - started),
    }
  } catch {
    return { online: false, latency: Math.round(performance.now() - started) }
  } finally {
    window.clearTimeout(timer)
  }
}

export async function generateServerTime(accessKey: string): Promise<number | null> {
  try {
    const response = await fetch(`${APP_CONFIG.adminProxy}/user/generateHmac`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessKey, method: 'GET' }),
    })
    if (!response.ok) return null
    // The helper's JSON timestamp is emitted in milliseconds while the admin
    // filter validates seconds, so it cannot be trusted for clock sync.
    // The standard Date response header gives the server's current time.
    const serverDate = response.headers.get('date')
    if (!serverDate) return null
    const parsed = Date.parse(serverDate)
    return Number.isFinite(parsed) ? parsed : null
  } catch {
    return null
  }
}

export async function syncClockOffset(accessKey: string): Promise<number> {
  const serverTime = await generateServerTime(accessKey)
  if (serverTime === null) return 0
  return serverTime - Date.now()
}

export function isAdminProfile(profile: UserProfile): boolean {
  return profile.authorities.some(
    (policy) => policy.pattern === '*' && policy.authorities.includes('admin'),
  )
}

export function flattenProfile(profile: UserProfile): {
  permissions: string[]
  patterns: string[]
} {
  const permissions = new Set<string>()
  for (const policy of profile.authorities) {
    for (const authority of policy.authorities) permissions.add(authority)
  }
  return {
    permissions: [...permissions].sort(),
    patterns: profile.authorities.map((policy) => policy.pattern).sort(),
  }
}

export async function getUser(
  operator: Credentials,
  accessKey: string,
  clockOffset = 0,
): Promise<UserProfile> {
  return adminFetch<UserProfile>(
    operator,
    'GET',
    `/user/${encodeURIComponent(accessKey)}`,
    undefined,
    clockOffset,
  )
}

export async function createUser(
  operator: Credentials,
  accessKey: string,
  clockOffset = 0,
): Promise<UserResponse> {
  return adminFetch<UserResponse>(operator, 'POST', '/user', { accessKey }, clockOffset)
}

export async function rotateUserSecret(
  operator: Credentials,
  accessKey: string,
  clockOffset = 0,
): Promise<UserResponse> {
  return adminFetch<UserResponse>(operator, 'PUT', '/user', { accessKey }, clockOffset)
}

export async function deleteUser(
  operator: Credentials,
  accessKey: string,
  clockOffset = 0,
): Promise<void> {
  await adminFetch<string>(operator, 'DELETE', `/user/${encodeURIComponent(accessKey)}`, undefined, clockOffset)
}

export async function addAuthorization(
  operator: Credentials,
  accessKey: string,
  pattern: string,
  clockOffset = 0,
): Promise<void> {
  await adminFetch<string>(
    operator,
    'POST',
    '/autherization',
    { accessKey, pattern },
    clockOffset,
  )
}

export async function removeAuthorization(
  operator: Credentials,
  accessKey: string,
  pattern: string,
  clockOffset = 0,
): Promise<void> {
  const query = `accessKey=${encodeURIComponent(accessKey)}&pattern=${encodeURIComponent(pattern)}`
  await adminFetch<string>(operator, 'DELETE', `/autherization?${query}`, undefined, clockOffset)
}

export async function addPermission(
  operator: Credentials,
  accessKey: string,
  pattern: string,
  authority: string,
  clockOffset = 0,
): Promise<void> {
  await adminFetch<string>(
    operator,
    'POST',
    '/permissions',
    { accessKey, pattern, authority },
    clockOffset,
  )
}

export async function removePermission(
  operator: Credentials,
  accessKey: string,
  pattern: string,
  authority: string,
  clockOffset = 0,
): Promise<void> {
  const query =
    `accessKey=${encodeURIComponent(accessKey)}` +
    `&pattern=${encodeURIComponent(pattern)}` +
    `&permission=${encodeURIComponent(authority)}`
  await adminFetch<string>(operator, 'DELETE', `/permissions?${query}`, undefined, clockOffset)
}

export async function createAccount(
  operator: Credentials,
  draft: AccountDraft,
  clockOffset = 0,
): Promise<CreateAccountResult> {
  const created = await createUser(operator, draft.accessKey, clockOffset)
  const warnings: string[] = []
  const pattern = draft.pattern.trim() || '*'

  try {
    await addAuthorization(operator, draft.accessKey, pattern, clockOffset)
  } catch (error) {
    warnings.push(
      `Authorization pattern "${pattern}" could not be created: ${
        error instanceof Error ? error.message : 'unknown error'
      }`,
    )
  }

  for (const permission of draft.permissions) {
    try {
      await addPermission(operator, draft.accessKey, pattern, permission, clockOffset)
    } catch (error) {
      warnings.push(
        `Permission "${permission}" could not be granted: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      )
    }
  }

  return {
    accessKey: created.accessKey,
    secretKey: created.secretKey,
    warnings,
  }
}

export function knownUserFromProfile(profile: UserProfile): Omit<KnownUser, 'createdAt'> {
  const { permissions, patterns } = flattenProfile(profile)
  return {
    accessKey: profile.accessKey,
    pattern: patterns[0] ?? '*',
    permissions,
    note: 'synced from AdminAPI',
  }
}
