import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { CatalogObject, TransferTask } from '../types'
import { randomId } from '../lib/crypto'
import { guessContentType } from '../lib/files'
import { formatBytes, joinKey } from '../lib/format'
import { uploadFile } from '../lib/uploader'
import { useAuth } from './AuthContext'
import { makeObjectId, useCatalog } from './CatalogContext'
import { useToast } from './ToastContext'

interface TransferContextValue {
  tasks: TransferTask[]
  busy: boolean
  enqueue: (files: File[], bucket: string, prefix?: string) => void
  dismiss: (id: string) => void
  clearFinished: () => void
}

const TransferContext = createContext<TransferContextValue | null>(null)

export function TransferProvider({ children }: { children: ReactNode }) {
  const { session, clockOffset } = useAuth()
  const { addObject, addBucket, log } = useCatalog()
  const toast = useToast()
  const [tasks, setTasks] = useState<TransferTask[]>([])

  const patch = useCallback((id: string, updates: Partial<TransferTask>) => {
    setTasks((current) => current.map((task) => (task.id === id ? { ...task, ...updates } : task)))
  }, [])

  const enqueue = useCallback(
    (files: File[], bucket: string, prefix = '') => {
      if (!session) {
        toast.error('Not signed in', 'Sign in before uploading objects.')
        return
      }
      const cleanBucket = bucket.trim()
      if (!cleanBucket) {
        toast.error('Choose a bucket', 'Every object needs a bucket name.')
        return
      }
      if (!files.length) return

      addBucket(cleanBucket)

      const queue = files.map((file) => {
        const key = joinKey(prefix, file.name)
        const task: TransferTask = {
          id: randomId(),
          fileName: file.name,
          bucket: cleanBucket,
          key,
          size: file.size,
          loaded: 0,
          status: 'queued',
          mode: file.size > 16 * 1024 * 1024 ? 'multipart' : 'single',
          startedAt: Date.now(),
        }
        return { task, file }
      })

      setTasks((current) => [...current, ...queue.map((item) => item.task)])

      void (async () => {
        for (const item of queue) {
          const { task, file } = item
          patch(task.id, { status: 'running', loaded: 0 })
          let lastTick = 0
          try {
            const result = await uploadFile({
              credentials: {
                accessKey: session.accessKey,
                secretKey: session.secretKey,
              },
              bucket: cleanBucket,
              key: task.key,
              file,
              contentType: guessContentType(file),
              clockOffset,
              onProgress: (loaded) => {
                const now = performance.now()
                if (now - lastTick > 70 || loaded >= file.size) {
                  lastTick = now
                  patch(task.id, { loaded })
                }
              },
            })

            const object: CatalogObject = {
              id: makeObjectId(cleanBucket, task.key, result.versionId),
              bucket: cleanBucket,
              key: task.key,
              versionId: result.versionId,
              size: file.size,
              contentType: guessContentType(file),
              uploadedAt: Date.now(),
              etag: result.etag,
              source: 'upload',
              multipart: result.multipart,
            }
            addObject(object)
            log({
              kind: 'upload',
              title: `Uploaded ${task.fileName}`,
              detail: `s3://${cleanBucket}/${task.key} · ${formatBytes(file.size)}${
                result.multipart ? ' · multipart' : ''
              }`,
              tone: 'success',
            })
            patch(task.id, { status: 'done', loaded: file.size })
            toast.success(
              result.multipart ? 'Multipart upload complete' : 'Upload complete',
              `${task.fileName} → ${cleanBucket}/${task.key}`,
            )
          } catch (error) {
            const message =
              error instanceof Error ? error.message : 'The upload failed for an unknown reason.'
            patch(task.id, { status: 'error', error: message })
            log({
              kind: 'upload',
              title: `Upload failed: ${task.fileName}`,
              detail: message,
              tone: 'danger',
            })
            toast.error(`Upload failed: ${task.fileName}`, message)
          }
        }
      })()
    },
    [session, clockOffset, addBucket, addObject, log, patch, toast],
  )

  const dismiss = useCallback((id: string) => {
    setTasks((current) => current.filter((task) => task.id !== id))
  }, [])

  const clearFinished = useCallback(() => {
    setTasks((current) =>
      current.filter(
        (task) =>
          task.status !== 'done' && task.status !== 'error' && task.status !== 'cancelled',
      ),
    )
  }, [])

  const busy = useMemo(
    () => tasks.some((task) => task.status === 'queued' || task.status === 'running'),
    [tasks],
  )

  const value = useMemo<TransferContextValue>(
    () => ({ tasks, busy, enqueue, dismiss, clearFinished }),
    [tasks, busy, enqueue, dismiss, clearFinished],
  )

  return <TransferContext.Provider value={value}>{children}</TransferContext.Provider>
}

export function useTransfers(): TransferContextValue {
  const context = useContext(TransferContext)
  if (!context) throw new Error('useTransfers must be used inside TransferProvider')
  return context
}
