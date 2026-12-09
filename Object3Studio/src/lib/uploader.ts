import type { Credentials } from '../types'
import {
  buildCompletePartsXml,
  parseS3ErrorText,
  parseUploadId,
  S3ApiError,
  s3Xhr,
  type XhrS3Response,
} from './sigv4'

export const MULTIPART_THRESHOLD = 16 * 1024 * 1024
export const MULTIPART_PART_SIZE = 8 * 1024 * 1024

export interface UploadRequest {
  credentials: Credentials
  bucket: string
  key: string
  file: File
  contentType: string
  clockOffset: number
  onProgress: (loaded: number, total: number) => void
}

export interface UploadResult {
  versionId: string
  etag?: string
  multipart: boolean
}

function responseError(response: XhrS3Response): S3ApiError {
  const payload = parseS3ErrorText(response.text)
  return new S3ApiError(
    payload?.message ?? `Upload failed with HTTP ${response.status}.`,
    response.status,
    payload?.code ?? `HTTP_${response.status}`,
  )
}

async function uploadSingle(request: UploadRequest): Promise<UploadResult> {
  const response = await s3Xhr({
    credentials: request.credentials,
    method: 'PUT',
    bucket: request.bucket,
    key: request.key,
    payloadHash: 'UNSIGNED-PAYLOAD',
    clockOffset: request.clockOffset,
    contentType: request.contentType,
    body: request.file,
    onUploadProgress: request.onProgress,
  })
  if (!response.ok) throw responseError(response)
  request.onProgress(request.file.size, request.file.size)
  return {
    versionId: response.headers['x-amz-version-id'] ?? '',
    etag: response.headers.etag?.replace(/"/g, ''),
    multipart: false,
  }
}

async function uploadMultipart(request: UploadRequest): Promise<UploadResult> {
  const start = await s3Xhr({
    credentials: request.credentials,
    method: 'POST',
    bucket: request.bucket,
    key: request.key,
    query: [['uploads', '']],
    clockOffset: request.clockOffset,
  })
  if (!start.ok) throw responseError(start)
  const uploadId = parseUploadId(start.text)

  const parts: { partNumber: number; etag: string }[] = []
  let uploaded = 0
  let partNumber = 1

  try {
    while (uploaded < request.file.size) {
      const end = Math.min(uploaded + MULTIPART_PART_SIZE, request.file.size)
      const blob = request.file.slice(uploaded, end)
      const base = uploaded
      const response = await s3Xhr({
        credentials: request.credentials,
        method: 'PUT',
        bucket: request.bucket,
        key: request.key,
        query: [
          ['partNumber', String(partNumber)],
          ['uploadId', uploadId],
        ],
        payloadHash: 'UNSIGNED-PAYLOAD',
        clockOffset: request.clockOffset,
        contentType: 'application/octet-stream',
        body: blob,
        onUploadProgress: (loaded) => {
          request.onProgress(Math.min(base + loaded, request.file.size), request.file.size)
        },
      })
      if (!response.ok) throw responseError(response)
      const etag = response.headers.etag?.replace(/"/g, '') ?? ''
      if (!etag) {
        throw new S3ApiError(
          `Part ${partNumber} was uploaded but no ETag was returned.`,
          response.status,
          'MissingETag',
        )
      }
      parts.push({ partNumber, etag })
      uploaded = end
      partNumber += 1
    }

    const complete = await s3Xhr({
      credentials: request.credentials,
      method: 'POST',
      bucket: request.bucket,
      key: request.key,
      query: [['uploadId', uploadId]],
      payloadHash: 'UNSIGNED-PAYLOAD',
      clockOffset: request.clockOffset,
      contentType: 'application/xml',
      body: buildCompletePartsXml(parts),
    })
    if (!complete.ok) throw responseError(complete)
    request.onProgress(request.file.size, request.file.size)
    return {
      versionId: complete.headers['x-amz-version-id'] ?? '',
      etag: parts.at(-1)?.etag,
      multipart: true,
    }
  } catch (error) {
    try {
      await s3Xhr({
        credentials: request.credentials,
        method: 'DELETE',
        bucket: request.bucket,
        key: request.key,
        query: [['uploadId', uploadId]],
        clockOffset: request.clockOffset,
      })
    } catch {
      // Best-effort cleanup only.
    }
    throw error
  }
}

export async function uploadFile(request: UploadRequest): Promise<UploadResult> {
  if (request.file.size > MULTIPART_THRESHOLD) {
    return uploadMultipart(request)
  }
  return uploadSingle(request)
}
