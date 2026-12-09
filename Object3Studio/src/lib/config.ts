export const APP_CONFIG = {
  s3Proxy: import.meta.env.VITE_S3_PROXY ?? '/s3',
  adminProxy: import.meta.env.VITE_ADMIN_PROXY ?? '/admin',
  signHost: import.meta.env.VITE_S3_SIGN_HOST ?? 'localhost:8080',
  region: import.meta.env.VITE_S3_REGION ?? 'us-east-1',
  s3Endpoint: import.meta.env.VITE_S3_ENDPOINT ?? 'http://localhost:8080',
  adminEndpoint: import.meta.env.VITE_ADMIN_ENDPOINT ?? 'http://localhost:8081',
  service: 's3',
  terminator: 'aws4_request',
  algorithm: 'AWS4-HMAC-SHA256',
} as const

export const DEFAULT_ADMIN = {
  accessKey: 'admin',
  secretKey: 'admin-secret',
} as const

export const DEFAULT_BUCKET = 'my-bucket'

export const STORAGE_KEYS = {
  session: 'object3.studio.session.v1',
  operator: 'object3.studio.operator.v1',
  catalog: 'object3.studio.catalog.v1',
  knownUsers: 'object3.studio.users.v1',
} as const
