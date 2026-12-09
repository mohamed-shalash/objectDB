export interface Credentials {
  accessKey: string
  secretKey: string
}

export interface AuthorizationPolicy {
  pattern: string
  authorities: string[]
}

export interface UserProfile {
  accessKey: string
  active: boolean
  authorities: AuthorizationPolicy[]
}

export interface Session extends Credentials {
  isAdmin: boolean
  profile: UserProfile | null
  remember: boolean
  signedInAt: number
  clockOffset: number
  permissions: string[]
  patterns: string[]
}

export interface LocalBucket {
  name: string
  createdAt: number
  tone: number
}

export type ObjectSource = 'upload' | 'import'

export interface CatalogObject {
  id: string
  bucket: string
  key: string
  versionId: string
  size: number
  contentType: string
  uploadedAt: number
  etag?: string
  source: ObjectSource
  multipart?: boolean
}

export type ActivityKind =
  | 'upload'
  | 'download'
  | 'delete'
  | 'account'
  | 'permission'
  | 'signin'
  | 'bucket'
  | 'system'

export interface ActivityEntry {
  id: string
  kind: ActivityKind
  title: string
  detail?: string
  at: number
  tone?: 'success' | 'info' | 'warn' | 'danger'
}

export interface CatalogState {
  buckets: LocalBucket[]
  objects: CatalogObject[]
  activity: ActivityEntry[]
}

export interface KnownUser {
  accessKey: string
  pattern?: string
  permissions: string[]
  createdAt: number
  createdBy?: string
  note?: string
}

export interface ObjectRef {
  bucket: string
  key: string
  versionId?: string
}

export type TransferStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled'

export interface TransferTask {
  id: string
  fileName: string
  bucket: string
  key: string
  size: number
  loaded: number
  status: TransferStatus
  mode: 'single' | 'multipart'
  error?: string
  startedAt: number
}

export interface AccountDraft {
  accessKey: string
  pattern: string
  permissions: string[]
}
