import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { ActivityEntry, CatalogObject, CatalogState, LocalBucket } from '../types'
import { randomId } from '../lib/crypto'
import { createEmptyCatalog, loadCatalog, saveCatalog } from '../lib/storage'
import { useAuth } from './AuthContext'

interface LogInput {
  kind: ActivityEntry['kind']
  title: string
  detail?: string
  tone?: ActivityEntry['tone']
  at?: number
}

export interface CatalogStats {
  versions: number
  objects: number
  buckets: number
  totalSize: number
  largest: CatalogObject | null
}

interface CatalogContextValue {
  catalog: CatalogState
  stats: CatalogStats
  addBucket: (name: string) => void
  forgetBucket: (name: string) => void
  addObject: (object: CatalogObject) => void
  removeObject: (id: string) => void
  removeObjectVersion: (bucket: string, key: string, versionId: string) => void
  log: (entry: LogInput) => void
  clearHistory: () => void
  resetCatalog: () => void
  makeObjectId: (bucket: string, key: string, versionId?: string) => string
}

const CatalogContext = createContext<CatalogContextValue | null>(null)

export function bucketTone(name: string): number {
  let hash = 0
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) >>> 0
  }
  return hash % 6
}

export function makeObjectId(bucket: string, key: string, versionId?: string): string {
  return `${bucket}::${key}::${versionId || randomId()}`
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const accessKey = session?.accessKey ?? 'guest'
  const [catalog, setCatalog] = useState<CatalogState>(() =>
    session ? loadCatalog(accessKey) : createEmptyCatalog(),
  )

  const persist = useCallback(
    (next: CatalogState) => {
      setCatalog(next)
      if (session) saveCatalog(accessKey, next)
      return next
    },
    [accessKey, session],
  )

  const addBucket = useCallback(
    (name: string) => {
      const clean = name.trim()
      if (!clean) return
      setCatalog((current) => {
        if (current.buckets.some((bucket) => bucket.name === clean)) return current
        const bucket: LocalBucket = {
          name: clean,
          createdAt: Date.now(),
          tone: bucketTone(clean),
        }
        const next = { ...current, buckets: [bucket, ...current.buckets] }
        if (session) saveCatalog(accessKey, next)
        return next
      })
    },
    [accessKey, session],
  )

  const forgetBucket = useCallback(
    (name: string) => {
      setCatalog((current) => {
        const next = {
          ...current,
          buckets: current.buckets.filter((bucket) => bucket.name !== name),
          objects: current.objects.filter((object) => object.bucket !== name),
        }
        if (session) saveCatalog(accessKey, next)
        return next
      })
    },
    [accessKey, session],
  )

  const addObject = useCallback(
    (object: CatalogObject) => {
      setCatalog((current) => {
        const buckets = current.buckets.some((bucket) => bucket.name === object.bucket)
          ? current.buckets
          : [
              {
                name: object.bucket,
                createdAt: Date.now(),
                tone: bucketTone(object.bucket),
              },
              ...current.buckets,
            ]
        const exists = current.objects.some((item) => item.id === object.id)
        const objects = exists
          ? current.objects.map((item) => (item.id === object.id ? object : item))
          : [object, ...current.objects]
        const next = { ...current, buckets, objects }
        if (session) saveCatalog(accessKey, next)
        return next
      })
    },
    [accessKey, session],
  )

  const removeObject = useCallback(
    (id: string) => {
      setCatalog((current) => {
        const next = { ...current, objects: current.objects.filter((item) => item.id !== id) }
        if (session) saveCatalog(accessKey, next)
        return next
      })
    },
    [accessKey, session],
  )

  const removeObjectVersion = useCallback(
    (bucket: string, key: string, versionId: string) => {
      setCatalog((current) => {
        const next = {
          ...current,
          objects: current.objects.filter(
            (item) =>
              !(item.bucket === bucket && item.key === key && item.versionId === versionId),
          ),
        }
        if (session) saveCatalog(accessKey, next)
        return next
      })
    },
    [accessKey, session],
  )

  const log = useCallback(
    (entry: LogInput) => {
      setCatalog((current) => {
        const item: ActivityEntry = {
          id: randomId(),
          kind: entry.kind,
          title: entry.title,
          detail: entry.detail,
          at: entry.at ?? Date.now(),
          tone: entry.tone ?? 'info',
        }
        const next = { ...current, activity: [item, ...current.activity].slice(0, 160) }
        if (session) saveCatalog(accessKey, next)
        return next
      })
    },
    [accessKey, session],
  )

  const clearHistory = useCallback(() => {
    setCatalog((current) => {
      const next = { ...current, activity: [] }
      if (session) saveCatalog(accessKey, next)
      return next
    })
  }, [accessKey, session])

  const resetCatalog = useCallback(() => {
    const next = createEmptyCatalog()
    persist(next)
  }, [persist])

  const stats = useMemo<CatalogStats>(() => {
    const keys = new Set(catalog.objects.map((object) => `${object.bucket}/${object.key}`))
    const totalSize = catalog.objects.reduce((sum, object) => sum + object.size, 0)
    const largest = catalog.objects.reduce<CatalogObject | null>(
      (best, object) => (!best || object.size > best.size ? object : best),
      null,
    )
    return {
      versions: catalog.objects.length,
      objects: keys.size,
      buckets: catalog.buckets.length,
      totalSize,
      largest,
    }
  }, [catalog])

  const value = useMemo<CatalogContextValue>(
    () => ({
      catalog,
      stats,
      addBucket,
      forgetBucket,
      addObject,
      removeObject,
      removeObjectVersion,
      log,
      clearHistory,
      resetCatalog,
      makeObjectId,
    }),
    [
      catalog,
      stats,
      addBucket,
      forgetBucket,
      addObject,
      removeObject,
      removeObjectVersion,
      log,
      clearHistory,
      resetCatalog,
    ],
  )

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog(): CatalogContextValue {
  const context = useContext(CatalogContext)
  if (!context) throw new Error('useCatalog must be used inside CatalogProvider')
  return context
}
