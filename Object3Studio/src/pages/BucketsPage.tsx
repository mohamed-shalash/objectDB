import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Boxes, CloudUpload, FolderOpen, HardDrive, Layers, Plus, Search, Trash, Triangle, X } from 'lucide-react'
import { useCatalog } from '../context/CatalogContext'
import { useToast } from '../context/ToastContext'
import { formatBytes, formatRelative, pluralize, s3Uri } from '../lib/format'
import {
  Badge,
  EmptyState,
  Field,
  Input,
} from '../components/Common'
import { ConfirmDialog, Modal } from '../components/Modal'

interface BucketRow {
  name: string
  createdAt: number
  tone: number
  size: number
  versions: number
  keys: number
  lastUpload: number
}

function bucketIsValid(name: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(name.trim())
}

export function BucketsPage() {
  const { catalog, addBucket, forgetBucket, log } = useCatalog()
  const toast = useToast()
  const navigate = useNavigate()

  const [query, setQuery] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<BucketRow | null>(null)

  const rows = useMemo<BucketRow[]>(() => {
    const map = new Map<
      string,
      { size: number; versions: number; keys: Set<string>; lastUpload: number }
    >()
    for (const bucket of catalog.buckets) {
      map.set(bucket.name, { size: 0, versions: 0, keys: new Set(), lastUpload: 0 })
    }
    for (const object of catalog.objects) {
      const entry =
        map.get(object.bucket) ?? { size: 0, versions: 0, keys: new Set<string>(), lastUpload: 0 }
      entry.size += object.size
      entry.versions += 1
      entry.keys.add(object.key)
      entry.lastUpload = Math.max(entry.lastUpload, object.uploadedAt)
      map.set(object.bucket, entry)
    }
    return catalog.buckets
      .map((bucket) => {
        const entry = map.get(bucket.name) ?? {
          size: 0,
          versions: 0,
          keys: new Set<string>(),
          lastUpload: 0,
        }
        return {
          name: bucket.name,
          createdAt: bucket.createdAt,
          tone: bucket.tone,
          size: entry.size,
          versions: entry.versions,
          keys: entry.keys.size,
          lastUpload: entry.lastUpload,
        }
      })
      .filter((row) => row.name.toLowerCase().includes(query.trim().toLowerCase()))
  }, [catalog, query])

  const maxSize = Math.max(1, ...rows.map((row) => row.size))
  const totalSize = rows.reduce((sum, row) => sum + row.size, 0)
  const totalObjects = rows.reduce((sum, row) => sum + row.keys, 0)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const clean = name.trim()
    if (!bucketIsValid(clean)) {
      setError('Use 1–63 letters, numbers, dots, dashes or underscores; start with a letter or number.')
      return
    }
    if (catalog.buckets.some((bucket) => bucket.name === clean)) {
      setError('A bucket with that name already exists in this catalog.')
      return
    }
    addBucket(clean)
    log({
      kind: 'bucket',
      title: `Created bucket ${clean}`,
      detail: 'Buckets are implicit on ObjectStoreDB — this namespace lives in your local catalog.',
      tone: 'success',
    })
    toast.success('Bucket added', `s3://${clean}`)
    setCreateOpen(false)
    setName('')
  }

  const confirmDelete = () => {
    if (!deleteTarget) return
    forgetBucket(deleteTarget.name)
    log({
      kind: 'bucket',
      title: `Forgot bucket ${deleteTarget.name}`,
      detail: 'Removed from the local catalog. Objects on the storage engine were not deleted.',
      tone: 'warn',
    })
    toast.warning(
      'Bucket removed from catalog',
      `Objects in s3://${deleteTarget.name} were not touched on the server.`,
    )
    setDeleteTarget(null)
  }

  return (
    <div className="page buckets-page">
      <div className="page-head">
        <div className="page-head-copy">
          <span className="eyebrow">
            <Boxes size={14} />
            Namespaces
          </span>
          <h1>Buckets with a sense of place.</h1>
          <p>
            Keep every namespace tidy. Buckets are created implicitly by ObjectStoreDB, so this
            catalog is the map your browser uses to browse them.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} />
            New bucket
          </button>
        </div>
      </div>

      <section className="bucket-overview">
        <div className="bucket-overview-copy">
          <span className="eyebrow">
            <Layers size={13} />
            Catalog overview
          </span>
          <strong>{pluralize(catalog.buckets.length, 'bucket')}</strong>
          <p>
            {pluralize(totalObjects, 'object')} · {formatBytes(totalSize)} of tracked latest
            versions.
          </p>
        </div>
        <div className="bucket-overview-bars" aria-hidden="true">
          {rows.slice(0, 8).map((row) => (
            <span key={row.name} className={`bucket-tone tone-${row.tone}`}>
              <i style={{ height: `${Math.max(12, (row.size / maxSize) * 100)}%` }} />
            </span>
          ))}
          {rows.length === 0 ? <span className="bucket-overview-empty">no buckets yet</span> : null}
        </div>
      </section>

      <div className="filter-row">
        <div className="toolbar-search input-shell buckets-search">
          <Search size={16} />
          <input
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter buckets by name…"
            aria-label="Filter buckets"
          />
          {query ? (
            <button
              type="button"
              className="toolbar-clear"
              onClick={() => setQuery('')}
              aria-label="Clear bucket filter"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
        <span className="filter-count">
          <Boxes size={13} />
          {pluralize(rows.length, 'bucket')}
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Boxes size={28} />}
          title={catalog.buckets.length === 0 ? 'No buckets in this catalog' : 'No bucket matches that name'}
          description={
            catalog.buckets.length === 0
              ? 'Create a namespace to group your uploads. The storage engine creates it on first write.'
              : 'Clear the filter to see every bucket in this workspace.'
          }
          action={
            catalog.buckets.length === 0 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
                <Plus size={15} />
                Create a bucket
              </button>
            ) : (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setQuery('')}>
                Clear filter
              </button>
            )
          }
        />
      ) : (
        <div className="bucket-grid">
          {rows.map((row) => (
            <article key={row.name} className={`bucket-card bucket-tone-${row.tone}`}>
              <span className="bucket-card-glow" aria-hidden="true" />
              <header className="bucket-card-head">
                <span className={`bucket-icon tone-${row.tone}`}>
                  <Boxes size={20} />
                </span>
                <Badge tone={row.keys ? 'success' : 'neutral'}>
                  {row.keys ? `${pluralize(row.keys, 'object')}` : 'empty'}
                </Badge>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm icon-btn-danger bucket-delete"
                  title="Remove from catalog"
                  onClick={() => setDeleteTarget(row)}
                >
                  <Trash size={14} />
                </button>
              </header>

              <h3>{row.name}</h3>
              <p className="bucket-uri">{s3Uri(row.name, '')}</p>

              <div className="bucket-card-stats">
                <div>
                  <span>Stored</span>
                  <strong>{formatBytes(row.size)}</strong>
                </div>
                <div>
                  <span>Versions</span>
                  <strong>{row.versions}</strong>
                </div>
                <div>
                  <span>Updated</span>
                  <strong>{row.lastUpload ? formatRelative(row.lastUpload) : '—'}</strong>
                </div>
              </div>

              <div className="bucket-meter">
                <span
                  className={`bucket-meter-fill tone-${row.tone}`}
                  style={{ width: `${Math.max(4, (row.size / maxSize) * 100)}%` }}
                />
              </div>

              <footer className="bucket-card-foot">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => navigate(`/app/files?bucket=${encodeURIComponent(row.name)}`)}
                >
                  <FolderOpen size={14} />
                  Browse
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() =>
                    navigate(`/app/files?bucket=${encodeURIComponent(row.name)}&upload=1`)
                  }
                >
                  <CloudUpload size={14} />
                  Upload
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a bucket"
        subtitle="Namespaces are local until the first signed write reaches ObjectStoreDB."
        icon={<Boxes size={19} />}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="bucket-form" className="btn btn-primary">
              <Plus size={15} />
              Create bucket
            </button>
          </>
        }
      >
        <form id="bucket-form" className="modal-form" onSubmit={submit}>
          {error ? (
            <div className="alert alert-danger">
              <Triangle size={16} />
              <div>
                <strong>Invalid bucket name</strong>
                <p>{error}</p>
              </div>
            </div>
          ) : null}
          <Field
            label="Bucket name"
            hint="Examples: brand-assets, team.photos, archive-2026."
          >
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. brand-assets"
              icon={<Boxes size={16} />}
              autoFocus
              spellCheck={false}
            />
          </Field>
          <div className="info-tiles">
            <div className="info-tile">
              <span>
                <FolderOpen size={15} />
              </span>
              <div>
                <strong>Implicit on the server</strong>
                <p>ObjectStoreDB treats the first path segment as the bucket. No create call exists.</p>
              </div>
            </div>
            <div className="info-tile">
              <span>
                <HardDrive size={15} />
              </span>
              <div>
                <strong>Local map</strong>
                <p>This name is saved in your browser catalog so the UI can group objects.</p>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove bucket from catalog?"
        confirmLabel="Remove from catalog"
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        message={
          deleteTarget ? (
            <>
              <p>
                <strong>{deleteTarget.name}</strong> and its {pluralize(deleteTarget.versions, 'catalog version')} will
                disappear from this browser.
              </p>
              <p className="confirm-soft">
                Objects on ObjectStoreDB are not deleted. You can relink them later with Import
                existing.
              </p>
            </>
          ) : null
        }
      />
    </div>
  )
}
