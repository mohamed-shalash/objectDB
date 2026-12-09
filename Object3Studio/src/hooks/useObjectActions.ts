import { useCallback, useState } from 'react'
import type { CatalogObject, ObjectRef } from '../types'
import { downloadObject as fetchObjectBlob, S3ApiError, s3Fetch } from '../lib/sigv4'
import { basename, formatBytes, s3Uri } from '../lib/format'
import { saveBlob } from '../lib/files'
import { useAuth } from '../context/AuthContext'
import { useCatalog } from '../context/CatalogContext'
import { useToast } from '../context/ToastContext'

export function useObjectActions() {
  const { session, clockOffset } = useAuth()
  const { removeObject, log } = useCatalog()
  const toast = useToast()
  const [busyId, setBusyId] = useState<string | null>(null)

  const download = useCallback(
    async (ref: ObjectRef, label?: string) => {
      if (!session) return
      setBusyId(`${ref.bucket}/${ref.key}`)
      try {
        const blob = await fetchObjectBlob(
          { accessKey: session.accessKey, secretKey: session.secretKey },
          ref,
          clockOffset,
        )
        saveBlob(blob, label || basename(ref.key))
        log({
          kind: 'download',
          title: `Downloaded ${basename(ref.key)}`,
          detail: `${s3Uri(ref.bucket, ref.key)}${ref.versionId ? ` · version ${ref.versionId.slice(0, 8)}` : ''} · ${formatBytes(blob.size)}`,
          tone: 'info',
        })
        toast.success('Download ready', `${basename(ref.key)} · ${formatBytes(blob.size)}`)
      } catch (error) {
        const message =
          error instanceof S3ApiError || error instanceof Error
            ? error.message
            : 'The download failed.'
        toast.error('Download failed', message)
      } finally {
        setBusyId(null)
      }
    },
    [session, clockOffset, log, toast],
  )

  const remove = useCallback(
    async (object: CatalogObject): Promise<boolean> => {
      if (!session) return false
      setBusyId(object.id)
      try {
        const response = await s3Fetch({
          credentials: { accessKey: session.accessKey, secretKey: session.secretKey },
          method: 'DELETE',
          bucket: object.bucket,
          key: object.key,
          query: object.versionId ? [['versionId', object.versionId]] : [],
          clockOffset,
        })
        if (!response.ok) {
          const text = await response.text()
          throw new Error(
            /<Message>(.*?)<\/Message>/i.exec(text)?.[1] ?? `Delete failed (HTTP ${response.status})`,
          )
        }
        removeObject(object.id)
        log({
          kind: 'delete',
          title: `Deleted ${basename(object.key)}`,
          detail: `${s3Uri(object.bucket, object.key)}${object.versionId ? ` · version ${object.versionId.slice(0, 8)}` : ''}`,
          tone: 'danger',
        })
        toast.success('Object deleted', `${object.bucket}/${object.key}`)
        return true
      } catch (error) {
        toast.error(
          'Delete failed',
          error instanceof Error ? error.message : 'The object could not be deleted.',
        )
        return false
      } finally {
        setBusyId(null)
      }
    },
    [session, clockOffset, removeObject, log, toast],
  )

  return { download, remove, busyId }
}
