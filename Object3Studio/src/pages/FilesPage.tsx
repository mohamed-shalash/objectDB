import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowDownToLine,
  ArrowUpDown,
  Boxes,
  Check,
  ChevronRight,
  CloudUpload,
  Copy,
  Eye,
  FileText,
  FolderOpen,
  Grid2x2,
  HardDrive,
  Layers,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Trash,
  Triangle,
  X,
} from 'lucide-react'
import type { CatalogObject } from '../types'
import { useAuth } from '../context/AuthContext'
import { useCatalog } from '../context/CatalogContext'
import { useTransfers } from '../context/TransferContext'
import { useToast } from '../context/ToastContext'
import { useObjectActions } from '../hooks/useObjectActions'
import { headObject } from '../lib/sigv4'
import { fileKind, kindLabel, type FileKind } from '../lib/files'
import {
  basename,
  dirname,
  formatBytes,
  formatDate,
  formatRelative,
  joinKey,
  pluralize,
  s3Uri,
} from '../lib/format'
import {
  Badge,
  CopyButton,
  EmptyState,
  Field,
  Input,
  ObjectGlyph,
  Spinner,
} from '../components/Common'
import { ConfirmDialog, Drawer, Modal } from '../components/Modal'
import { PreviewModal } from '../components/PreviewModal'

interface ObjectGroup {
  id: string
  bucket: string
  key: string
  latest: CatalogObject
  versions: CatalogObject[]
  size: number
}

type ViewMode = 'grid' | 'list'
type SortMode = 'newest' | 'oldest' | 'name' | 'size'
type TypeFilter = 'all' | 'image' | 'video' | 'audio' | 'document' | 'code' | 'archive'

const TYPE_FILTERS: { id: TypeFilter; label: string }[] = [
  { id: 'all', label: 'All types' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'document', label: 'Documents' },
  { id: 'code', label: 'Code' },
  { id: 'archive', label: 'Archives' },
]

const SORTS: { id: SortMode; label: string }[] = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'name', label: 'Name A → Z' },
  { id: 'size', label: 'Largest first' },
]

function matchesType(kind: FileKind, filter: TypeFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'document') return ['pdf', 'doc', 'sheet', 'text'].includes(kind)
  return kind === filter
}

function bucketIsValid(name: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(name.trim())
}

export function FilesPage() {
  const { session } = useAuth()
  const { catalog, addObject, log } = useCatalog()
  const { enqueue } = useTransfers()
  const { download, remove, busyId } = useObjectActions()
  const toast = useToast()
  const [params, setParams] = useSearchParams()

  const query = params.get('q') ?? ''
  const bucketFilter = params.get('bucket') ?? 'all'

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [sort, setSort] = useState<SortMode>('newest')
  const [view, setView] = useState<ViewMode>('grid')

  const [uploadOpen, setUploadOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detailVersion, setDetailVersion] = useState<string | null>(null)
  const [preview, setPreview] = useState<CatalogObject | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CatalogObject | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (params.get('upload') === '1') {
      setUploadOpen(true)
      const next = new URLSearchParams(params)
      next.delete('upload')
      setParams(next, { replace: true })
    }
  }, [params, setParams])

  const setParam = (name: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (!value || value === 'all') next.delete(name)
    else next.set(name, value)
    setParams(next, { replace: true })
  }

  const groups = useMemo<ObjectGroup[]>(() => {
    const map = new Map<string, CatalogObject[]>()
    for (const object of catalog.objects) {
      const id = `${object.bucket}\u0000${object.key}`
      const list = map.get(id)
      if (list) list.push(object)
      else map.set(id, [object])
    }
    return [...map.entries()].map(([id, versions]) => {
      const sorted = [...versions].sort((a, b) => b.uploadedAt - a.uploadedAt)
      const latest = sorted[0]
      return {
        id,
        bucket: latest.bucket,
        key: latest.key,
        latest,
        versions: sorted,
        size: latest.size,
      }
    })
  }, [catalog.objects])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const result = groups.filter((group) => {
      if (bucketFilter !== 'all' && group.bucket !== bucketFilter) return false
      if (!matchesType(fileKind(group.key, group.latest.contentType), typeFilter)) return false
      if (!needle) return true
      return (
        group.key.toLowerCase().includes(needle) ||
        group.bucket.toLowerCase().includes(needle)
      )
    })
    const sorted = [...result]
    if (sort === 'newest') sorted.sort((a, b) => b.latest.uploadedAt - a.latest.uploadedAt)
    if (sort === 'oldest') sorted.sort((a, b) => a.latest.uploadedAt - b.latest.uploadedAt)
    if (sort === 'size') sorted.sort((a, b) => b.size - a.size)
    if (sort === 'name') {
      sorted.sort((a, b) =>
        basename(a.key).localeCompare(basename(b.key), undefined, { sensitivity: 'base' }),
      )
    }
    return sorted
  }, [groups, query, bucketFilter, typeFilter, sort])

  const totals = useMemo(() => {
    const size = groups.reduce((sum, group) => sum + group.latest.size, 0)
    const versions = groups.reduce((sum, group) => sum + group.versions.length, 0)
    const latestUpload = groups.reduce((max, group) => Math.max(max, group.latest.uploadedAt), 0)
    return { size, versions, latestUpload }
  }, [groups])

  const detailGroup = groups.find((group) => group.id === detailId) ?? null
  const detailObject =
    detailGroup?.versions.find((item) => item.versionId === detailVersion) ??
    detailGroup?.latest ??
    null

  const openDetail = (group: ObjectGroup) => {
    setDetailId(group.id)
    setDetailVersion(group.latest.versionId)
  }

  const closeDetail = () => {
    setDetailId(null)
    setDetailVersion(null)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const removed = await remove(deleteTarget)
    setDeleting(false)
    if (removed) {
      const remaining = groups
        .find((group) => group.id === detailId)
        ?.versions.filter((item) => item.id !== deleteTarget.id)
      if (detailId && (!remaining || remaining.length === 0)) closeDetail()
      if (preview?.id === deleteTarget.id) setPreview(null)
      setDeleteTarget(null)
    }
  }

  const defaultBucket =
    bucketFilter !== 'all' ? bucketFilter : catalog.buckets[0]?.name ?? 'my-bucket'

  if (!session) return null

  return (
    <div className="page files-page">
      <div className="page-head">
        <div className="page-head-copy">
          <span className="eyebrow">
            <FolderOpen size={14} />
            Object browser
          </span>
          <h1>Your objects, in order.</h1>
          <p>
            Browse every version in your local catalog, preview media, and pull files straight
            from your signed ObjectStoreDB sessions.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-outline" onClick={() => setImportOpen(true)}>
            <Plus size={16} />
            Import existing
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setUploadOpen(true)}>
            <CloudUpload size={16} />
            Upload objects
          </button>
        </div>
      </div>

      <section className="files-summary">
        <div className="summary-chip">
          <span className="summary-icon tone-emerald">
            <Layers size={16} />
          </span>
          <div>
            <strong>{pluralize(groups.length, 'object')}</strong>
            <span>{pluralize(totals.versions, 'version')} tracked</span>
          </div>
        </div>
        <div className="summary-chip">
          <span className="summary-icon tone-sky">
            <HardDrive size={16} />
          </span>
          <div>
            <strong>{formatBytes(totals.size)}</strong>
            <span>Latest-version footprint</span>
          </div>
        </div>
        <div className="summary-chip">
          <span className="summary-icon tone-violet">
            <Boxes size={16} />
          </span>
          <div>
            <strong>{pluralize(catalog.buckets.length, 'bucket')}</strong>
            <span>Namespaces in catalog</span>
          </div>
        </div>
        <div className="summary-chip">
          <span className="summary-icon tone-amber">
            <CloudUpload size={16} />
          </span>
          <div>
            <strong>{totals.latestUpload ? formatRelative(totals.latestUpload) : 'No writes yet'}</strong>
            <span>Most recent upload</span>
          </div>
        </div>
      </section>

      <section className="toolbar-card">
        <div className="toolbar-search input-shell">
          <Search size={16} />
          <input
            className="input"
            value={query}
            onChange={(event) => setParam('q', event.target.value)}
            placeholder="Search by object key or bucket…"
            aria-label="Search objects"
          />
          {query ? (
            <button
              type="button"
              className="toolbar-clear"
              onClick={() => setParam('q', null)}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        <label className="toolbar-select">
          <span>Bucket</span>
          <select
            value={bucketFilter}
            onChange={(event) => setParam('bucket', event.target.value)}
          >
            <option value="all">All buckets</option>
            {catalog.buckets.map((bucket) => (
              <option key={bucket.name} value={bucket.name}>
                {bucket.name}
              </option>
            ))}
          </select>
        </label>

        <label className="toolbar-select">
          <span>Sort</span>
          <span className="select-with-icon">
            <ArrowUpDown size={14} />
            <select value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
              {SORTS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </span>
        </label>

        <div className="view-toggle" role="group" aria-label="View mode">
          <button
            type="button"
            className={view === 'grid' ? 'is-active' : ''}
            onClick={() => setView('grid')}
            aria-label="Grid view"
            title="Grid view"
          >
            <Grid2x2 size={16} />
          </button>
          <button
            type="button"
            className={view === 'list' ? 'is-active' : ''}
            onClick={() => setView('list')}
            aria-label="List view"
            title="List view"
          >
            <List size={17} />
          </button>
        </div>
      </section>

      <div className="filter-row">
        <div className="filter-chips">
          {TYPE_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              className={`filter-chip ${typeFilter === filter.id ? 'is-active' : ''}`}
              onClick={() => setTypeFilter(filter.id)}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <span className="filter-count">
          <SlidersHorizontal size={13} />
          {pluralize(filtered.length, 'result')}
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderOpen size={28} />}
          title={groups.length === 0 ? 'Your catalog is empty' : 'No objects match those filters'}
          description={
            groups.length === 0
              ? 'Upload a file — or import something that already lives in a bucket — to start building your catalog.'
              : 'Try a different bucket, type, or search phrase to widen the view.'
          }
          action={
            groups.length === 0 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setUploadOpen(true)}>
                <CloudUpload size={15} />
                Upload your first object
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  const next = new URLSearchParams(params)
                  next.delete('q')
                  next.delete('bucket')
                  setParams(next, { replace: true })
                  setTypeFilter('all')
                }}
              >
                Reset filters
              </button>
            )
          }
        />
      ) : view === 'grid' ? (
        <div className="object-grid">
          {filtered.map((group) => {
            const kind = fileKind(group.key, group.latest.contentType)
            return (
              <article
                key={group.id}
                className="object-card"
                tabIndex={0}
                role="button"
                onClick={() => openDetail(group)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    openDetail(group)
                  }
                }}
              >
                <div className={`object-card-top glyph-${kind}`}>
                  <ObjectGlyph kind={kind} size={24} />
                  <Badge tone="neutral">{kindLabel(kind)}</Badge>
                  {group.versions.length > 1 ? (
                    <Badge tone="violet">{group.versions.length} versions</Badge>
                  ) : null}
                </div>
                <div className="object-card-copy">
                  <strong title={group.key}>{basename(group.key)}</strong>
                  <span title={`${group.bucket}/${group.key}`}>
                    <Boxes size={12} />
                    {group.bucket}
                    {dirname(group.key) ? `/${dirname(group.key)}` : ''}
                  </span>
                </div>
                <div className="object-card-meta">
                  <span>{formatBytes(group.size)}</span>
                  <span>{formatRelative(group.latest.uploadedAt)}</span>
                </div>
                <div className="object-card-actions" onClick={(event) => event.stopPropagation()}>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Preview object"
                    onClick={() => setPreview(group.latest)}
                  >
                    <Eye size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Download latest"
                    onClick={() => void download(group.latest, basename(group.key))}
                  >
                    <ArrowDownToLine size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Show details"
                    onClick={() => openDetail(group)}
                  >
                    <ChevronRight size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm icon-btn-danger"
                    title="Delete"
                    onClick={() => setDeleteTarget(group.latest)}
                  >
                    <Trash size={15} />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="object-table">
          <div className="object-table-head">
            <span>Object</span>
            <span>Bucket</span>
            <span>Size</span>
            <span>Versions</span>
            <span>Updated</span>
            <span aria-hidden="true" />
          </div>
          {filtered.map((group) => {
            const kind = fileKind(group.key, group.latest.contentType)
            return (
              <div
                key={group.id}
                className="object-table-row"
                onClick={() => openDetail(group)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    openDetail(group)
                  }
                }}
              >
                <div className="object-table-name">
                  <ObjectGlyph kind={kind} size={18} />
                  <div>
                    <strong>{basename(group.key)}</strong>
                    <span>{dirname(group.key) || 'root of bucket'}</span>
                  </div>
                </div>
                <span className="mono-cell">{group.bucket}</span>
                <span>{formatBytes(group.size)}</span>
                <span>
                  {group.versions.length > 1 ? (
                    <Badge tone="violet">{group.versions.length}</Badge>
                  ) : (
                    <span className="muted-dash">1</span>
                  )}
                </span>
                <span>{formatRelative(group.latest.uploadedAt)}</span>
                <div className="object-table-actions" onClick={(event) => event.stopPropagation()}>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Preview"
                    onClick={() => setPreview(group.latest)}
                  >
                    <Eye size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Download"
                    onClick={() => void download(group.latest, basename(group.key))}
                  >
                    <ArrowDownToLine size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm icon-btn-danger"
                    title="Delete"
                    onClick={() => setDeleteTarget(group.latest)}
                  >
                    <Trash size={15} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        buckets={catalog.buckets.map((bucket) => bucket.name)}
        defaultBucket={defaultBucket}
        onSubmit={(files, bucket, prefix) => {
          enqueue(files, bucket, prefix)
          setUploadOpen(false)
        }}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        buckets={catalog.buckets.map((bucket) => bucket.name)}
        defaultBucket={defaultBucket}
        onImported={(object, reused) => {
          addObject(object)
          log({
            kind: 'upload',
            title: `${reused ? 'Relinked' : 'Imported'} ${basename(object.key)}`,
            detail: `${s3Uri(object.bucket, object.key)} · ${formatBytes(object.size)}`,
            tone: 'info',
          })
          toast.success(
            reused ? 'Object relinked' : 'Object imported',
            `${object.bucket}/${object.key}`,
          )
          setImportOpen(false)
          setDetailId(`${object.bucket}\u0000${object.key}`)
          setDetailVersion(object.versionId)
        }}
      />

      <PreviewModal
        open={preview !== null}
        objectRef={preview}
        title={preview ? basename(preview.key) : 'Preview'}
        onClose={() => setPreview(null)}
        onDownload={(ref) => void download(ref, basename(ref.key))}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this object?"
        confirmLabel="Delete object"
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        message={
          deleteTarget ? (
            <>
              <p>
                <strong>{basename(deleteTarget.key)}</strong> will be removed from{' '}
                <code>{deleteTarget.bucket}</code>.
              </p>
              <p className="confirm-soft">
                {deleteTarget.versionId
                  ? `This deletes version ${deleteTarget.versionId.slice(0, 10)} only. The catalog entry disappears once no versions remain.`
                  : 'This catalog entry is removed after the signed DELETE succeeds.'}
              </p>
            </>
          ) : null
        }
      />

      <Drawer
        open={detailGroup !== null}
        onClose={closeDetail}
        title={detailGroup ? basename(detailGroup.key) : 'Object details'}
        subtitle={detailGroup ? s3Uri(detailGroup.bucket, detailGroup.key) : undefined}
        footer={
          detailObject ? (
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setPreview(detailObject)}
              >
                <Eye size={15} />
                Preview
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void download(detailObject, basename(detailObject.key))}
              >
                <ArrowDownToLine size={15} />
                Download
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setDeleteTarget(detailObject)}
                disabled={busyId === detailObject.id}
              >
                <Trash size={15} />
                Delete
              </button>
            </>
          ) : null
        }
      >
        {detailGroup && detailObject ? (
          <div className="detail-stack">
            <div className="detail-hero">
              <ObjectGlyph key={detailObject.id} kind={fileKind(detailObject.key, detailObject.contentType)} size={30} />
              <div>
                <strong>{formatBytes(detailObject.size)}</strong>
                <span>latest known version · {kindLabel(fileKind(detailObject.key, detailObject.contentType))}</span>
              </div>
              {detailGroup.versions.length > 1 ? (
                <Badge tone="violet">{detailGroup.versions.length} versions</Badge>
              ) : null}
            </div>

            <section className="detail-section">
              <h3>
                <FileText size={14} /> Properties
              </h3>
              <dl className="detail-grid">
                <div>
                  <dt>Bucket</dt>
                  <dd>
                    <code>{detailObject.bucket}</code>
                    <CopyButton value={detailObject.bucket} label="" className="icon-btn icon-btn-sm" />
                  </dd>
                </div>
                <div>
                  <dt>Key</dt>
                  <dd className="detail-key">
                    <code>{detailObject.key}</code>
                    <CopyButton value={detailObject.key} label="" className="icon-btn icon-btn-sm" />
                  </dd>
                </div>
                <div>
                  <dt>Content type</dt>
                  <dd className="mono-cell">{detailObject.contentType || 'application/octet-stream'}</dd>
                </div>
                <div>
                  <dt>Uploaded</dt>
                  <dd>{formatDate(detailObject.uploadedAt)}</dd>
                </div>
                <div>
                  <dt>Version</dt>
                  <dd className="mono-cell">{detailObject.versionId || 'unversioned'}</dd>
                </div>
                <div>
                  <dt>ETag</dt>
                  <dd className="mono-cell">{detailObject.etag ? detailObject.etag.slice(0, 18) : '—'}</dd>
                </div>
                <div>
                  <dt>Source</dt>
                  <dd>
                    <Badge tone={detailObject.source === 'upload' ? 'success' : 'info'}>
                      {detailObject.source}
                    </Badge>
                    {detailObject.multipart ? <Badge tone="violet">multipart</Badge> : null}
                  </dd>
                </div>
                <div>
                  <dt>S3 URI</dt>
                  <dd className="detail-key">
                    <code>{s3Uri(detailObject.bucket, detailObject.key)}</code>
                  </dd>
                </div>
              </dl>
            </section>

            <section className="detail-section">
              <h3>
                <Layers size={14} /> Versions
                <span>{detailGroup.versions.length}</span>
              </h3>
              <div className="version-list">
                {detailGroup.versions.map((version, index) => (
                  <button
                    key={version.id}
                    type="button"
                    className={`version-row ${detailObject.id === version.id ? 'is-active' : ''}`}
                    onClick={() => setDetailVersion(version.versionId)}
                  >
                    <span className="version-index">{index === 0 ? 'latest' : `v${detailGroup.versions.length - index}`}</span>
                    <div>
                      <strong>{formatBytes(version.size)}</strong>
                      <span>{formatDate(version.uploadedAt)}</span>
                    </div>
                    <code>{version.versionId ? version.versionId.slice(0, 10) : '—'}</code>
                    {detailObject.id === version.id ? <Check size={14} className="text-success" /> : null}
                  </button>
                ))}
              </div>
            </section>

            <section className="detail-section">
              <h3>
                <Copy size={14} /> Signed access
              </h3>
              <p className="detail-note">
                Downloads and previews are fetched with a fresh AWS Signature V4 request built in
                this tab. Keys are never sent to a third party.
              </p>
            </section>
          </div>
        ) : null}
      </Drawer>
    </div>
  )
}

function UploadModal({
  open,
  onClose,
  buckets,
  defaultBucket,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  buckets: string[]
  defaultBucket: string
  onSubmit: (files: File[], bucket: string, prefix: string) => void
}) {
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [bucket, setBucket] = useState(defaultBucket)
  const [newBucket, setNewBucket] = useState('')
  const [prefix, setPrefix] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setMode(buckets.length ? 'existing' : 'new')
    setBucket(defaultBucket)
    setNewBucket('')
    setPrefix('')
    setFiles([])
    setDragging(false)
    setError(null)
  }, [open, buckets.length, defaultBucket])

  const targetBucket = mode === 'new' ? newBucket.trim() : bucket
  const totalSize = files.reduce((sum, file) => sum + file.size, 0)

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return
    setFiles((current) => {
      const seen = new Set(current.map((file) => `${file.name}:${file.size}`))
      return [
        ...current,
        ...Array.from(list).filter((file) => !seen.has(`${file.name}:${file.size}`)),
      ]
    })
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setDragging(false)
    addFiles(event.dataTransfer.files)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!targetBucket) {
      setError('Choose a bucket or give the new bucket a name.')
      return
    }
    if (!bucketIsValid(targetBucket)) {
      setError('Bucket names may use letters, numbers, dots, dashes and underscores.')
      return
    }
    if (!files.length) {
      setError('Add at least one file to upload.')
      return
    }
    onSubmit(files, targetBucket, prefix)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Upload objects"
      subtitle="Files over 16 MB automatically switch to an 8 MB multipart pipeline."
      icon={<CloudUpload size={19} />}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="upload-form"
            className="btn btn-primary"
            disabled={!files.length || !targetBucket}
          >
            <CloudUpload size={15} />
            Upload {files.length ? pluralize(files.length, 'file') : ''}
          </button>
        </>
      }
    >
      <form id="upload-form" className="modal-form" onSubmit={submit}>
        {error ? (
          <div className="alert alert-danger">
            <Triangle size={16} />
            <div>
              <strong>Check the form</strong>
              <p>{error}</p>
            </div>
          </div>
        ) : null}

        <div className="field-grid">
          <Field label="Destination bucket">
            <div className="bucket-picker">
              <div className="segmented">
                <button
                  type="button"
                  className={mode === 'existing' ? 'is-active' : ''}
                  onClick={() => setMode('existing')}
                  disabled={!buckets.length}
                >
                  Existing
                </button>
                <button
                  type="button"
                  className={mode === 'new' ? 'is-active' : ''}
                  onClick={() => setMode('new')}
                >
                  New bucket
                </button>
              </div>
              {mode === 'existing' ? (
                <select
                  className="input"
                  value={bucket}
                  onChange={(event) => setBucket(event.target.value)}
                >
                  {buckets.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={newBucket}
                  onChange={(event) => setNewBucket(event.target.value)}
                  placeholder="e.g. brand-assets"
                  icon={<Boxes size={15} />}
                  spellCheck={false}
                />
              )}
            </div>
          </Field>

          <Field
            label="Key prefix"
            hint="Optional folder-like prefix, e.g. campaigns/2026/"
          >
            <Input
              value={prefix}
              onChange={(event) => setPrefix(event.target.value)}
              placeholder="optional/folder/"
              icon={<FolderOpen size={15} />}
              spellCheck={false}
            />
          </Field>
        </div>

        <button
          type="button"
          className={`dropzone ${dragging ? 'is-dragging' : ''}`}
          onClick={() => input.current?.click()}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="dropzone-icon">
            <CloudUpload size={24} />
          </span>
          <strong>Drop files here, or click to browse</strong>
          <span>Everything is signed in this tab before it leaves the browser.</span>
          <em>{files.length ? `${pluralize(files.length, 'file')} · ${formatBytes(totalSize)}` : 'No files selected'}</em>
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ''
          }}
        />

        {files.length ? (
          <div className="upload-file-list">
            {files.map((file) => (
              <div className="upload-file" key={`${file.name}:${file.size}`}>
                <ObjectGlyph kind={fileKind(file.name, file.type)} size={16} />
                <div>
                  <strong>{file.name}</strong>
                  <span>
                    {formatBytes(file.size)} · {file.size > 16 * 1024 * 1024 ? 'multipart' : 'single request'}
                  </span>
                </div>
                <code>{joinKey(prefix, file.name)}</code>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  onClick={() => setFiles((current) => current.filter((item) => item !== file))}
                  aria-label={`Remove ${file.name}`}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </form>
    </Modal>
  )
}

function ImportModal({
  open,
  onClose,
  buckets,
  defaultBucket,
  onImported,
}: {
  open: boolean
  onClose: () => void
  buckets: string[]
  defaultBucket: string
  onImported: (object: CatalogObject, reused: boolean) => void
}) {
  const { session, clockOffset } = useAuth()
  const { catalog, makeObjectId } = useCatalog()
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [bucket, setBucket] = useState(defaultBucket)
  const [newBucket, setNewBucket] = useState('')
  const [key, setKey] = useState('')
  const [versionId, setVersionId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setMode(buckets.length ? 'existing' : 'new')
    setBucket(defaultBucket)
    setNewBucket('')
    setKey('')
    setVersionId('')
    setError(null)
    setBusy(false)
  }, [open, buckets.length, defaultBucket])

  const targetBucket = mode === 'new' ? newBucket.trim() : bucket

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!session) return
    if (!targetBucket) {
      setError('Choose a bucket for this object.')
      return
    }
    if (!bucketIsValid(targetBucket)) {
      setError('That bucket name contains unsupported characters.')
      return
    }
    if (!key.trim()) {
      setError('Enter the object key you want to relink.')
      return
    }

    setBusy(true)
    try {
      const head = await headObject(
        { accessKey: session.accessKey, secretKey: session.secretKey },
        { bucket: targetBucket, key: key.trim(), versionId: versionId.trim() || undefined },
        clockOffset,
      )
      const cleanVersion = versionId.trim() || head.versionId || ''
      const existing = catalog.objects.find(
        (object) =>
          object.bucket === targetBucket &&
          object.key === key.trim() &&
          object.versionId === cleanVersion,
      )
      const object: CatalogObject = existing ?? {
        id: makeObjectId(targetBucket, key.trim(), cleanVersion),
        bucket: targetBucket,
        key: key.trim(),
        versionId: cleanVersion,
        size: head.size,
        contentType: head.contentType,
        uploadedAt: Date.now(),
        source: 'import',
      }
      onImported(object, Boolean(existing))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The object could not be imported.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import an existing object"
      subtitle="No bucket listing exists yet, so relink a known key with a signed HEAD request."
      icon={<Plus size={19} />}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="import-form" className="btn btn-primary" disabled={busy}>
            {busy ? <Spinner size={15} /> : <Plus size={15} />}
            Verify &amp; import
          </button>
        </>
      }
    >
      <form id="import-form" className="modal-form" onSubmit={submit}>
        <p className="modal-note">
          The storage engine signs HEAD requests to confirm the object exists and reads its size
          and content type. Nothing is copied — only a catalog reference is created.
        </p>

        {error ? (
          <div className="alert alert-danger">
            <Triangle size={16} />
            <div>
              <strong>Import failed</strong>
              <p>{error}</p>
            </div>
          </div>
        ) : null}

        <Field label="Bucket">
          <div className="bucket-picker">
            <div className="segmented">
              <button
                type="button"
                className={mode === 'existing' ? 'is-active' : ''}
                onClick={() => setMode('existing')}
                disabled={!buckets.length}
              >
                Existing
              </button>
              <button
                type="button"
                className={mode === 'new' ? 'is-active' : ''}
                onClick={() => setMode('new')}
              >
                New bucket
              </button>
            </div>
            {mode === 'existing' ? (
              <select
                className="input"
                value={bucket}
                onChange={(event) => setBucket(event.target.value)}
              >
                {buckets.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                value={newBucket}
                onChange={(event) => setNewBucket(event.target.value)}
                placeholder="e.g. my-bucket"
                icon={<Boxes size={15} />}
                spellCheck={false}
              />
            )}
          </div>
        </Field>

        <Field label="Object key" hint="Exact key, including any folders. Example: photos/hero.png">
          <Input
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="path/to/object.ext"
            icon={<FileText size={15} />}
            spellCheck={false}
          />
        </Field>

        <Field
          label="Version id"
          hint="Optional. Leave blank to link the current version returned by the service."
        >
          <Input
            value={versionId}
            onChange={(event) => setVersionId(event.target.value)}
            placeholder="optional version id"
            icon={<Layers size={15} />}
            spellCheck={false}
          />
        </Field>
      </form>
    </Modal>
  )
}
