import type { Credentials, ObjectRef } from '../types'
import { APP_CONFIG } from './config'
import { bytesToHex, deriveSigningKey, hmacHex, sha256Hex } from './crypto'

export type QueryPair = [string, string]

export interface SignS3Input {
  credentials: Credentials
  method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD'
  bucket: string
  key: string
  query?: QueryPair[]
  payloadHash?: string
  clockOffset?: number
  contentType?: string
  extraHeaders?: Record<string, string>
}

export interface SignedS3Request {
  url: string
  method: SignS3Input['method']
  headers: Record<string, string>
  path: string
  queryString: string
}

export class S3ApiError extends Error {
  status: number
  code: string

  constructor(message: string, status = 0, code = 'RequestFailed') {
    super(message)
    this.name = 'S3ApiError'
    this.status = status
    this.code = code
  }
}

export interface S3ErrorPayload {
  code: string
  message: string
}

export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

export function parseS3ErrorText(text: string): S3ErrorPayload | null {
  if (!text) return null
  const code = /<Code>([\s\S]*?)<\/Code>/i.exec(text)?.[1]?.trim()
  const message = /<Message>([\s\S]*?)<\/Message>/i.exec(text)?.[1]?.trim()
  if (!code && !message) return null
  return {
    code: decodeXmlEntities(code || 'InternalError'),
    message: decodeXmlEntities(message || 'The storage service returned an error.'),
  }
}

export async function readS3Error(response: Response): Promise<S3ApiError> {
  let text = ''
  try {
    text = await response.text()
  } catch {
    // ignore
  }
  const payload = parseS3ErrorText(text)
  if (payload) {
    return new S3ApiError(payload.message, response.status, payload.code)
  }
  if (response.status === 0) {
    return new S3ApiError('Cannot reach the storage service. Is ObjectStoreDB running?', 0, 'Unreachable')
  }
  return new S3ApiError(
    `Storage request failed with HTTP ${response.status}${text ? `: ${text.slice(0, 160)}` : ''}`,
    response.status,
    `HTTP_${response.status}`,
  )
}

export function normalizeObjectKey(key: string): string {
  return key.replace(/^\/+/, '').replace(/\/{2,}/g, '/')
}

function encodedPath(bucket: string, key: string): string {
  const cleanKey = normalizeObjectKey(key)
  if (!cleanKey) return `/${encodeURIComponent(bucket)}`
  const encodedKey = cleanKey.split('/').map((part) => encodeURIComponent(part)).join('/')
  return `/${encodeURIComponent(bucket)}/${encodedKey}`
}

function encodeQueryPairs(pairs: QueryPair[]): { queryString: string; canonicalQuery: string } {
  const encoded = pairs
    .map(([name, value]) => [encodeURIComponent(name), encodeURIComponent(value)] as QueryPair)
    .sort((a, b) => {
      if (a[0] === b[0]) return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0
      return a[0] < b[0] ? -1 : 1
    })

  const queryString = encoded.map(([name, value]) => `${name}=${value}`).join('&')
  return { queryString, canonicalQuery: queryString }
}

function amzDateStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export async function signS3Request(input: SignS3Input): Promise<SignedS3Request> {
  const payloadHash = input.payloadHash ?? 'UNSIGNED-PAYLOAD'
  const now = new Date(Date.now() + (input.clockOffset ?? 0))
  const amzDate = amzDateStamp(now)
  const dateStamp = amzDate.slice(0, 8)
  const path = encodedPath(input.bucket, input.key)
  const { queryString, canonicalQuery } = encodeQueryPairs(input.query ?? [])

  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date'
  const canonicalHeaders =
    `host:${APP_CONFIG.signHost}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`

  const canonicalRequest = [
    input.method,
    path,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const scope = `${dateStamp}/${APP_CONFIG.region}/${APP_CONFIG.service}/${APP_CONFIG.terminator}`
  const stringToSign = [
    APP_CONFIG.algorithm,
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n')

  const signingKey = await deriveSigningKey(
    input.credentials.secretKey,
    dateStamp,
    APP_CONFIG.region,
  )
  const signature = await hmacHex(signingKey, stringToSign)

  const headers: Record<string, string> = {
    Authorization:
      `${APP_CONFIG.algorithm} Credential=${input.credentials.accessKey}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  }
  if (input.contentType) headers['Content-Type'] = input.contentType
  if (input.extraHeaders) Object.assign(headers, input.extraHeaders)

  return {
    url: `${APP_CONFIG.s3Proxy}${path}${queryString ? `?${queryString}` : ''}`,
    method: input.method,
    headers,
    path,
    queryString,
  }
}

export async function s3Fetch(
  input: SignS3Input,
  init?: Omit<RequestInit, 'method' | 'headers' | 'body'>,
): Promise<Response> {
  const signed = await signS3Request(input)
  return fetch(signed.url, {
    ...init,
    method: signed.method,
    headers: signed.headers,
  })
}

export interface S3ProbeResult {
  valid: boolean
  reachable: boolean
  warning?: string
  detail?: string
}

export async function checkS3Health(timeoutMs = 4000): Promise<{ online: boolean; latency: number }> {
  const started = performance.now()
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${APP_CONFIG.s3Proxy}/__object3_studio__/health`, {
      signal: controller.signal,
    })
    const text = await response.text()
    return {
      online: response.status === 403 && !!parseS3ErrorText(text),
      latency: Math.round(performance.now() - started),
    }
  } catch {
    return { online: false, latency: Math.round(performance.now() - started) }
  } finally {
    window.clearTimeout(timer)
  }
}

export async function probeS3Credentials(
  credentials: Credentials,
  clockOffset = 0,
  bucket = 'my-bucket',
): Promise<S3ProbeResult> {
  try {
    const response = await s3Fetch({
      credentials,
      method: 'GET',
      bucket,
      key: '__object3_studio_probe__',
      clockOffset,
    })
    const text = await response.text()
    const payload = parseS3ErrorText(text)

    if (response.status === 403) {
      if (payload?.code === 'SignatureDoesNotMatch') {
        return {
          valid: false,
          reachable: true,
          detail: 'The access key and secret key do not form a valid signature.',
        }
      }
      if (payload?.code === 'AccessDenied') {
        return {
          valid: true,
          reachable: true,
          warning: `Signed in, but this key has no read access to "${bucket}".`,
        }
      }
      return {
        valid: false,
        reachable: true,
        detail: payload?.message ?? 'The storage service rejected the request.',
      }
    }

    if (response.ok || response.status === 404 || (response.status === 500 && payload)) {
      return { valid: true, reachable: true }
    }

    if (payload) {
      return { valid: true, reachable: true, warning: payload.message }
    }

    return {
      valid: false,
      reachable: false,
      detail: 'Cannot reach ObjectStoreDB. Start it on port 8080 and try again.',
    }
  } catch (error) {
    return {
      valid: false,
      reachable: false,
      detail:
        error instanceof Error && error.name === 'AbortError'
          ? 'The storage service timed out.'
          : 'Cannot reach ObjectStoreDB. Start it on port 8080 and try again.',
    }
  }
}

export interface ObjectHead {
  size: number
  contentType: string
  versionId: string | null
}

export async function headObject(
  credentials: Credentials,
  ref: ObjectRef,
  clockOffset = 0,
): Promise<ObjectHead> {
  const query: QueryPair[] = ref.versionId ? [['versionId', ref.versionId]] : []
  const response = await s3Fetch({
    credentials,
    method: 'HEAD',
    bucket: ref.bucket,
    key: ref.key,
    query,
    clockOffset,
  })
  if (!response.ok) {
    throw await readS3Error(response)
  }

  let size = Number(response.headers.get('content-length') ?? 0)
  const contentType = response.headers.get('content-type') ?? 'application/octet-stream'
  const versionId = response.headers.get('x-amz-version-id')

  // The storage engine records the multipart completion payload length as the
  // object size, so HEAD can under-report multipart uploads. A one-byte range
  // request reports the real length in Content-Range; use it when available.
  if (size > 0) {
    try {
      const ranged = await s3Fetch({
        credentials,
        method: 'GET',
        bucket: ref.bucket,
        key: ref.key,
        query,
        clockOffset,
        extraHeaders: { Range: 'bytes=0-0' },
      })
      const total = /\/(\d+)\s*$/.exec(ranged.headers.get('content-range') ?? '')?.[1]
      if (ranged.status === 206 && total) size = Number(total)
      await ranged.body?.cancel()
    } catch {
      // Keep the HEAD values when range metadata is unavailable.
    }
  }

  return { size, contentType, versionId }
}

export async function downloadObject(
  credentials: Credentials,
  ref: ObjectRef,
  clockOffset = 0,
): Promise<Blob> {
  const query: QueryPair[] = ref.versionId ? [['versionId', ref.versionId]] : []
  const response = await s3Fetch({
    credentials,
    method: 'GET',
    bucket: ref.bucket,
    key: ref.key,
    query,
    clockOffset,
  })
  if (!response.ok) {
    throw await readS3Error(response)
  }
  return response.blob()
}

export interface XhrS3Input extends SignS3Input {
  body?: Blob | string | null
  onUploadProgress?: (loaded: number, total: number) => void
}

export interface XhrS3Response {
  status: number
  ok: boolean
  text: string
  headers: Record<string, string>
}

function parseXhrHeaders(raw: string): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const line of raw.trim().split(/[\r\n]+/)) {
    const index = line.indexOf(':')
    if (index > 0) {
      headers[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim()
    }
  }
  return headers
}

export async function s3Xhr(input: XhrS3Input): Promise<XhrS3Response> {
  const signed = await signS3Request(input)
  return new Promise<XhrS3Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(signed.method, signed.url, true)
    for (const [name, value] of Object.entries(signed.headers)) {
      if (name.toLowerCase() !== 'content-length') {
        xhr.setRequestHeader(name, value)
      }
    }
    xhr.responseType = 'text'

    if (input.onUploadProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          input.onUploadProgress?.(event.loaded, event.total)
        }
      }
    }

    xhr.onload = () => {
      resolve({
        status: xhr.status,
        ok: xhr.status >= 200 && xhr.status < 300,
        text: xhr.responseText ?? '',
        headers: parseXhrHeaders(xhr.getAllResponseHeaders()),
      })
    }
    xhr.onerror = () => {
      reject(
        new S3ApiError(
          'Network error while talking to ObjectStoreDB. Is the service running?',
          0,
          'NetworkError',
        ),
      )
    }
    xhr.ontimeout = () => {
      reject(new S3ApiError('The upload timed out.', 0, 'Timeout'))
    }

    xhr.send(input.body ?? null)
  })
}

export function parseUploadId(xml: string): string {
  const match = /<UploadId>([\s\S]*?)<\/UploadId>/i.exec(xml)
  if (!match) {
    throw new S3ApiError('The server did not return a multipart upload id.', 500, 'InvalidResponse')
  }
  return match[1].trim()
}

export function buildCompletePartsXml(parts: { partNumber: number; etag: string }[]): string {
  const partsXml = parts
    .map(
      (part) =>
        `<Part><PartNumber>${part.partNumber}</PartNumber><ETag>"${part.etag.replace(/"/g, '')}"</ETag></Part>`,
    )
    .join('')
  return `<CompleteMultipartUpload>${partsXml}</CompleteMultipartUpload>`
}

export function sha256HexOfEmptyString(): Promise<string> {
  return sha256Hex('')
}

export function shortHash(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return bytesToHex(new Uint8Array(new Uint32Array([hash >>> 0]).buffer))
}
