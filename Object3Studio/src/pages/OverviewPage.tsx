import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CloudUpload,
  Database,
  FolderOpen,
  HardDrive,
  Layers,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useCatalog } from '../context/CatalogContext'
import { useTransfers } from '../context/TransferContext'
import { useObjectActions } from '../hooks/useObjectActions'
import { formatBytes, formatRelative, pluralize, s3Uri } from '../lib/format'
import { fileKind } from '../lib/files'
import {
  Avatar,
  Badge,
  CopyButton,
  EmptyState,
  ObjectGlyph,
} from '../components/Common'
import { ActivityItem } from '../components/ActivityItem'
import { ServiceStatus } from '../components/ServiceStatus'
import { APP_CONFIG } from '../lib/config'

export function OverviewPage() {
  const { session } = useAuth()
  const { catalog, stats } = useCatalog()
  const { enqueue } = useTransfers()
  const { download } = useObjectActions()
  const navigate = useNavigate()

  const [bucket, setBucket] = useState(catalog.buckets[0]?.name ?? 'my-bucket')
  const [prefix, setPrefix] = useState('')
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const recent = useMemo(
    () => [...catalog.objects].sort((a, b) => b.uploadedAt - a.uploadedAt).slice(0, 6),
    [catalog.objects],
  )

  const bucketStats = useMemo(() => {
    const map = new Map<string, { size: number; versions: number; keys: Set<string> }>()
    for (const bucketName of catalog.buckets.map((item) => item.name)) {
      map.set(bucketName, { size: 0, versions: 0, keys: new Set() })
    }
    for (const object of catalog.objects) {
      const entry =
        map.get(object.bucket) ??
        { size: 0, versions: 0, keys: new Set<string>() }
      entry.size += object.size
      entry.versions += 1
      entry.keys.add(object.key)
      map.set(object.bucket, entry)
    }
    return [...map.entries()]
      .map(([name, data]) => ({ name, ...data, keys: data.keys.size }))
      .sort((a, b) => b.size - a.size)
  }, [catalog])

  const maxBucketSize = Math.max(1, ...bucketStats.map((item) => item.size))
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  const handleFiles = (files: FileList | null) => {
    if (!files?.length) return
    enqueue(Array.from(files), bucket, prefix)
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setDragging(false)
    handleFiles(event.dataTransfer.files)
  }

  if (!session) return null

  return (
    <div className="page overview-page">
      <section className="hero-panel">
        <div className="hero-copy">
          <span className="eyebrow">
            <Sparkles size={14} />
            {greeting}, {session.accessKey}
          </span>
          <h1>
            Your object cloud is
            <br />
            <span className="text-gradient">ready for lift-off.</span>
          </h1>
          <p>
            Everything you upload is signed with SigV4 and stored by your own engine. Browse your
            catalog, manage versions, and keep an eye on the control plane from one calm place.
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/app/files?upload=1')}
            >
              <CloudUpload size={17} />
              Upload objects
            </button>
            <Link className="btn btn-outline" to="/app/buckets">
              <Boxes size={17} />
              Explore buckets
            </Link>
          </div>
          <div className="hero-meta">
            <span className="hero-meta-item">
              <span className="hero-meta-dot" />
              {APP_CONFIG.s3Endpoint.replace(/^https?:\/\//, '')}
            </span>
            <span className="hero-meta-divider" />
            <span className="hero-meta-item">
              <LockKeyhole size={13} />
              requests signed in-browser
            </span>
          </div>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <span className="hero-halo" />
          <span className="hero-ring hero-ring-a" />
          <span className="hero-ring hero-ring-b" />
          <span className="hero-core">
            <Database size={30} />
          </span>
          <span className="hero-chip hero-chip-a">
            <span className="hero-chip-dot" /> objects
          </span>
          <span className="hero-chip hero-chip-b">{pluralize(stats.versions, 'version')}</span>
          <span className="hero-chip hero-chip-c">{formatBytes(stats.totalSize)}</span>
          <span className="hero-chip hero-chip-d">
            <ShieldCheck size={13} /> SigV4
          </span>
        </div>
      </section>

      <section className="stat-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span className="stat-icon tone-emerald">
              <FolderOpen size={18} />
            </span>
            <span className="stat-kicker">Objects</span>
          </div>
          <strong>{stats.objects.toLocaleString()}</strong>
          <p>{pluralize(stats.versions, 'version')} tracked in this browser</p>
          <span className="stat-bar">
            <span style={{ width: `${Math.min(100, stats.objects * 8 + 4)}%` }} />
          </span>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span className="stat-icon tone-sky">
              <HardDrive size={18} />
            </span>
            <span className="stat-kicker">Storage used</span>
          </div>
          <strong>{formatBytes(stats.totalSize)}</strong>
          <p>{stats.largest ? `Largest object · ${formatBytes(stats.largest.size)}` : 'No bytes stored yet'}</p>
          <span className="stat-bar">
            <span style={{ width: `${Math.min(100, catalog.objects.length * 7 + 3)}%` }} />
          </span>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span className="stat-icon tone-violet">
              <Boxes size={18} />
            </span>
            <span className="stat-kicker">Buckets</span>
          </div>
          <strong>{stats.buckets}</strong>
          <p>{catalog.buckets.slice(0, 3).map((item) => item.name).join(' · ') || 'Create your first bucket'}</p>
          <span className="stat-bar">
            <span style={{ width: `${Math.min(100, stats.buckets * 18 + 6)}%` }} />
          </span>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span className="stat-icon tone-amber">
              <ShieldCheck size={18} />
            </span>
            <span className="stat-kicker">Access</span>
          </div>
          <strong>{session.permissions.length || '—'}</strong>
          <p>{session.isAdmin ? 'Admin permissions active' : 'Granted by your operator'}</p>
          <span className="stat-bar">
            <span style={{ width: `${Math.min(100, session.permissions.length * 22 + 6)}%` }} />
          </span>
        </article>
      </section>

      <div className="overview-grid">
        <section className="panel span-2 recent-panel">
          <header className="panel-head">
            <div>
              <h2>Recent objects</h2>
              <p>The last writes your signed session produced.</p>
            </div>
            <Link className="text-link" to="/app/files">
              View all <ArrowRight size={14} />
            </Link>
          </header>

          {recent.length === 0 ? (
            <EmptyState
              icon={<CloudUpload size={26} />}
              title="No objects in orbit yet"
              description="Upload a file, or import an object that already exists in a bucket."
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/app/files?upload=1')}>
                  <CloudUpload size={15} />
                  Upload your first object
                </button>
              }
            />
          ) : (
            <div className="recent-list">
              {recent.map((object) => {
                const kind = fileKind(object.key, object.contentType)
                const versions = catalog.objects.filter(
                  (item) => item.bucket === object.bucket && item.key === object.key,
                ).length
                return (
                  <div className="recent-row" key={object.id}>
                    <ObjectGlyph kind={kind} />
                    <button
                      type="button"
                      className="recent-main"
                      onClick={() => navigate(`/app/files?q=${encodeURIComponent(object.key)}`)}
                    >
                      <strong>{object.key.split('/').pop()}</strong>
                      <span>
                        {object.bucket}/{object.key}
                      </span>
                    </button>
                    <div className="recent-meta">
                      {versions > 1 ? <Badge tone="violet">v{versions}</Badge> : null}
                      <span>{formatBytes(object.size)}</span>
                      <time>{formatRelative(object.uploadedAt)}</time>
                    </div>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      title="Download latest version"
                      onClick={() => void download(object, object.key.split('/').pop())}
                    >
                      <ArrowDownToLine size={15} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="panel quick-upload-panel">
          <header className="panel-head">
            <div>
              <h2>Drop &amp; store</h2>
              <p>Files over 16 MB go through multipart.</p>
            </div>
            <span className="panel-icon">
              <CloudUpload size={17} />
            </span>
          </header>

          <div className="field-grid compact">
            <label className="mini-field">
              <span>Bucket</span>
              <select value={bucket} onChange={(event) => setBucket(event.target.value)}>
                {catalog.buckets.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mini-field">
              <span>Prefix</span>
              <input
                value={prefix}
                onChange={(event) => setPrefix(event.target.value)}
                placeholder="optional/folder/"
                spellCheck={false}
              />
            </label>
          </div>

          <button
            type="button"
            className={`dropzone dropzone-compact ${dragging ? 'is-dragging' : ''}`}
            onClick={() => fileInput.current?.click()}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <span className="dropzone-icon">
              <CloudUpload size={21} />
            </span>
            <strong>Drop files or click to browse</strong>
            <span>Signed upload · progress in the tray</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              handleFiles(event.target.files)
              event.target.value = ''
            }}
          />

          <div className="quick-upload-foot">
            <span>
              <Layers size={13} /> 8 MB parts
            </span>
            <span>
              <LockKeyhole size={13} /> browser-side signing
            </span>
          </div>
        </section>

        <section className="panel access-panel">
          <header className="panel-head">
            <div>
              <h2>Access &amp; permissions</h2>
              <p>What this key can do.</p>
            </div>
            <span className="panel-icon">
              <ShieldCheck size={17} />
            </span>
          </header>

          <div className="access-identity">
            <Avatar name={session.accessKey} size={44} />
            <div>
              <strong>{session.accessKey}</strong>
              <span>{session.isAdmin ? 'Operator · control plane' : 'Storage member'}</span>
            </div>
            <Badge tone={session.isAdmin ? 'violet' : 'neutral'}>
              {session.isAdmin ? 'admin' : 'member'}
            </Badge>
          </div>

          <div className="chip-row">
            {(session.permissions.length ? session.permissions : ['managed by operator']).map(
              (permission) => (
                <Badge
                  key={permission}
                  tone={
                    permission === 'admin'
                      ? 'violet'
                      : permission === 'delete'
                        ? 'danger'
                        : permission === 'write'
                          ? 'warn'
                          : permission === 'read'
                            ? 'success'
                            : 'neutral'
                  }
                >
                  {permission}
                </Badge>
              ),
            )}
          </div>

          <div className="access-patterns">
            <span>Patterns</span>
            <code>{session.patterns.length ? session.patterns.join(' · ') : 'not synced'}</code>
          </div>

          <div className="access-foot">
            <CopyButton value={s3Uri(bucket, '')} label="Copy bucket URI" className="btn btn-ghost btn-sm" />
            <Link className="text-link" to="/app/access">
              Manage <ArrowUpRight size={14} />
            </Link>
          </div>
        </section>

        <section className="panel bucket-mix">
          <header className="panel-head">
            <div>
              <h2>Storage map</h2>
              <p>Catalog size by bucket.</p>
            </div>
            <span className="panel-icon">
              <Boxes size={17} />
            </span>
          </header>

          {bucketStats.length === 0 ? (
            <p className="soft-empty">No buckets yet.</p>
          ) : (
            <div className="bucket-bars">
              {bucketStats.slice(0, 5).map((item, index) => (
                <div className="bucket-bar-row" key={item.name}>
                  <div className="bucket-bar-head">
                    <span>
                      <i className={`bucket-tone tone-${index % 6}`} />
                      {item.name}
                    </span>
                    <span>{formatBytes(item.size)}</span>
                  </div>
                  <div className="bucket-bar">
                    <span
                      className={`bucket-bar-fill tone-${index % 6}`}
                      style={{ width: `${Math.max(3, (item.size / maxBucketSize) * 100)}%` }}
                    />
                  </div>
                  <div className="bucket-bar-meta">
                    {pluralize(item.keys, 'object')} · {pluralize(item.versions, 'version')}
                  </div>
                </div>
              ))}
            </div>
          )}

          <Link className="text-link bucket-mix-link" to="/app/buckets">
            Open bucket browser <ArrowRight size={14} />
          </Link>
        </section>

        <section className="panel activity-panel">
          <header className="panel-head">
            <div>
              <h2>Activity</h2>
              <p>A local trail of this workspace.</p>
            </div>
            <Link className="text-link" to="/app/activity">
              All activity <ArrowRight size={14} />
            </Link>
          </header>

          {catalog.activity.length === 0 ? (
            <p className="soft-empty">Actions will appear here as you upload and manage objects.</p>
          ) : (
            <ul className="activity-list">
              {catalog.activity.slice(0, 5).map((entry) => (
                <ActivityItem key={entry.id} entry={entry} compact />
              ))}
            </ul>
          )}
        </section>

        <section className="panel connection-panel span-3">
          <div className="connection-copy">
            <span className="panel-icon">
              <Database size={17} />
            </span>
            <div>
              <h2>Connected to your own engine</h2>
              <p>
                ObjectStoreDB handles storage on <code>{APP_CONFIG.s3Endpoint}</code>; AdminAPI
                runs the control plane on <code>{APP_CONFIG.adminEndpoint}</code>. Vite proxies
                both so the browser never hits a CORS wall.
              </p>
            </div>
          </div>
          <div className="connection-side">
            <ServiceStatus />
            <CopyButton
              value={APP_CONFIG.s3Endpoint}
              label="Copy endpoint"
              className="btn btn-outline btn-sm"
            />
          </div>
        </section>
      </div>
    </div>
  )
}
