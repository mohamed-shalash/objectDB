import type { CatalogState, KnownUser, Session } from '../types'
import { DEFAULT_BUCKET, STORAGE_KEYS } from './config'
import { randomId } from './crypto'

function readJson<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function writeJson(storage: Storage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage can be unavailable in private modes; the app still works in-memory.
  }
}

export function saveSession(session: Session): void {
  if (session.remember) {
    writeJson(localStorage, STORAGE_KEYS.session, session)
    sessionStorage.removeItem(STORAGE_KEYS.session)
  } else {
    writeJson(sessionStorage, STORAGE_KEYS.session, session)
    localStorage.removeItem(STORAGE_KEYS.session)
  }
}

export function loadSession(): Session | null {
  const session =
    readJson<Session>(sessionStorage, STORAGE_KEYS.session) ??
    readJson<Session>(localStorage, STORAGE_KEYS.session)
  if (!session?.accessKey || !session?.secretKey) return null
  return session
}

export function clearSession(): void {
  sessionStorage.removeItem(STORAGE_KEYS.session)
  localStorage.removeItem(STORAGE_KEYS.session)
}

export interface OperatorCredentials {
  accessKey: string
  secretKey: string
}

export function saveOperator(operator: OperatorCredentials): void {
  writeJson(sessionStorage, STORAGE_KEYS.operator, operator)
}

export function loadOperator(): OperatorCredentials | null {
  return readJson<OperatorCredentials>(sessionStorage, STORAGE_KEYS.operator)
}

export function clearOperator(): void {
  sessionStorage.removeItem(STORAGE_KEYS.operator)
}

export function catalogStorageKey(accessKey: string): string {
  return `${STORAGE_KEYS.catalog}.${accessKey}`
}

export function createEmptyCatalog(): CatalogState {
  return {
    buckets: [
      {
        name: DEFAULT_BUCKET,
        createdAt: Date.now(),
        tone: 0,
      },
    ],
    objects: [],
    activity: [
      {
        id: randomId(),
        kind: 'system',
        title: 'Workspace ready',
        detail: 'Your local object catalog lives in this browser.',
        at: Date.now(),
        tone: 'info',
      },
    ],
  }
}

export function loadCatalog(accessKey: string): CatalogState {
  const stored = readJson<CatalogState>(localStorage, catalogStorageKey(accessKey))
  if (!stored) return createEmptyCatalog()
  return {
    buckets: Array.isArray(stored.buckets) ? stored.buckets : [],
    objects: Array.isArray(stored.objects) ? stored.objects : [],
    activity: Array.isArray(stored.activity) ? stored.activity : [],
  }
}

export function saveCatalog(accessKey: string, catalog: CatalogState): void {
  writeJson(localStorage, catalogStorageKey(accessKey), catalog)
}

export function clearCatalog(accessKey: string): void {
  localStorage.removeItem(catalogStorageKey(accessKey))
}

export function loadKnownUsers(): KnownUser[] {
  return readJson<KnownUser[]>(localStorage, STORAGE_KEYS.knownUsers) ?? []
}

export function saveKnownUsers(users: KnownUser[]): void {
  writeJson(localStorage, STORAGE_KEYS.knownUsers, users)
}

export function rememberKnownUser(user: KnownUser): KnownUser[] {
  const users = loadKnownUsers()
  const index = users.findIndex((item) => item.accessKey === user.accessKey)
  if (index >= 0) {
    users[index] = { ...users[index], ...user }
  } else {
    users.unshift(user)
  }
  saveKnownUsers(users)
  return users
}

export function forgetKnownUser(accessKey: string): KnownUser[] {
  const users = loadKnownUsers().filter((user) => user.accessKey !== accessKey)
  saveKnownUsers(users)
  return users
}
