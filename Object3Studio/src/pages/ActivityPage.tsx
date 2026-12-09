import { useMemo, useState } from 'react'
import {
  Activity,
  ArrowDownToLine,
  Boxes,
  CloudUpload,
  LogIn,
  Search,
  ShieldCheck,
  Sparkles,
  Trash,
  UserPlus,
  X,
} from 'lucide-react'
import type { ActivityEntry, ActivityKind } from '../types'
import { useCatalog } from '../context/CatalogContext'
import { useToast } from '../context/ToastContext'
import { pluralize } from '../lib/format'
import { ActivityItem } from '../components/ActivityItem'
import { Badge, EmptyState } from '../components/Common'
import { ConfirmDialog } from '../components/Modal'

const KIND_META: Record<
  ActivityKind,
  { label: string; icon: typeof Activity; tone: 'success' | 'info' | 'warn' | 'danger' }
> = {
  upload: { label: 'Uploads', icon: CloudUpload, tone: 'success' },
  download: { label: 'Downloads', icon: ArrowDownToLine, tone: 'info' },
  delete: { label: 'Deletes', icon: Trash, tone: 'danger' },
  account: { label: 'Accounts', icon: UserPlus, tone: 'info' },
  permission: { label: 'Policy', icon: ShieldCheck, tone: 'warn' },
  signin: { label: 'Sign-ins', icon: LogIn, tone: 'info' },
  bucket: { label: 'Buckets', icon: Boxes, tone: 'warn' },
  system: { label: 'System', icon: Sparkles, tone: 'info' },
}

const FILTERS: { id: 'all' | ActivityKind; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'upload', label: 'Uploads' },
  { id: 'download', label: 'Downloads' },
  { id: 'delete', label: 'Deletes' },
  { id: 'account', label: 'Accounts' },
  { id: 'permission', label: 'Policy' },
  { id: 'bucket', label: 'Buckets' },
  { id: 'signin', label: 'Sign-ins' },
  { id: 'system', label: 'System' },
]

function dayLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

export function ActivityPage() {
  const { catalog, clearHistory } = useCatalog()
  const toast = useToast()
  const [kind, setKind] = useState<'all' | ActivityKind>('all')
  const [query, setQuery] = useState('')
  const [clearOpen, setClearOpen] = useState(false)

  const counts = useMemo(() => {
    const map = new Map<ActivityKind, number>()
    for (const entry of catalog.activity) {
      map.set(entry.kind, (map.get(entry.kind) ?? 0) + 1)
    }
    return map
  }, [catalog.activity])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return catalog.activity.filter((entry) => {
      if (kind !== 'all' && entry.kind !== kind) return false
      if (!needle) return true
      return (
        entry.title.toLowerCase().includes(needle) ||
        (entry.detail ?? '').toLowerCase().includes(needle)
      )
    })
  }, [catalog.activity, kind, query])

  const groups = useMemo(() => {
    const map = new Map<string, ActivityEntry[]>()
    for (const entry of filtered) {
      const label = dayLabel(entry.at)
      const list = map.get(label)
      if (list) list.push(entry)
      else map.set(label, [entry])
    }
    return [...map.entries()]
  }, [filtered])

  const maxKind = Math.max(1, ...counts.values())
  const uploads = counts.get('upload') ?? 0
  const downloads = counts.get('download') ?? 0
  const policyChanges = (counts.get('permission') ?? 0) + (counts.get('account') ?? 0)

  const confirmClear = () => {
    clearHistory()
    setClearOpen(false)
    toast.info('History cleared', 'The local activity trail is empty again.')
  }

  return (
    <div className="page activity-page">
      <div className="page-head">
        <div className="page-head-copy">
          <span className="eyebrow">
            <Activity size={14} />
            Local trail
          </span>
          <h1>Every signal, in sequence.</h1>
          <p>
            A private log of the signed work this browser performed. Nothing here is sent to your
            services — it lives beside your catalog.
          </p>
        </div>
        <div className="page-head-actions">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setClearOpen(true)}
            disabled={catalog.activity.length === 0}
          >
            <Trash size={15} />
            Clear history
          </button>
        </div>
      </div>

      <section className="activity-summary">
        <div className="summary-chip">
          <span className="summary-icon tone-emerald">
            <Activity size={16} />
          </span>
          <div>
            <strong>{pluralize(catalog.activity.length, 'event')}</strong>
            <span>Captured locally</span>
          </div>
        </div>
        <div className="summary-chip">
          <span className="summary-icon tone-sky">
            <CloudUpload size={16} />
          </span>
          <div>
            <strong>{uploads}</strong>
            <span>Successful writes</span>
          </div>
        </div>
        <div className="summary-chip">
          <span className="summary-icon tone-violet">
            <ArrowDownToLine size={16} />
          </span>
          <div>
            <strong>{downloads}</strong>
            <span>Signed downloads</span>
          </div>
        </div>
        <div className="summary-chip">
          <span className="summary-icon tone-amber">
            <ShieldCheck size={16} />
          </span>
          <div>
            <strong>{policyChanges}</strong>
            <span>Account &amp; policy changes</span>
          </div>
        </div>
      </section>

      <div className="activity-layout">
        <section className="panel activity-feed span-2">
          <header className="panel-head">
            <div>
              <h2>Timeline</h2>
              <p>{pluralize(filtered.length, 'event')} in view.</p>
            </div>
            <div className="toolbar-search input-shell activity-search">
              <Search size={15} />
              <input
                className="input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search the trail…"
                aria-label="Search activity"
              />
              {query ? (
                <button type="button" className="toolbar-clear" onClick={() => setQuery('')} aria-label="Clear search">
                  <X size={13} />
                </button>
              ) : null}
            </div>
          </header>

          <div className="filter-chips activity-chips">
            {FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                className={`filter-chip ${kind === filter.id ? 'is-active' : ''}`}
                onClick={() => setKind(filter.id)}
              >
                {filter.label}
                {filter.id !== 'all' && counts.get(filter.id) ? (
                  <em>{counts.get(filter.id)}</em>
                ) : null}
              </button>
            ))}
          </div>

          {groups.length === 0 ? (
            <EmptyState
              compact
              icon={<Activity size={26} />}
              title={catalog.activity.length === 0 ? 'The trail is quiet' : 'Nothing matches'}
              description={
                catalog.activity.length === 0
                  ? 'Upload, download, or manage an object and it will appear here.'
                  : 'Try another category or a broader search phrase.'
              }
            />
          ) : (
            <div className="timeline">
              {groups.map(([label, entries]) => (
                <div className="timeline-group" key={label}>
                  <div className="timeline-day">
                    <span>{label}</span>
                    <em>{pluralize(entries.length, 'event')}</em>
                  </div>
                  <ul className="activity-list">
                    {entries.map((entry) => (
                      <ActivityItem key={entry.id} entry={entry} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="panel signal-panel">
          <header className="panel-head">
            <div>
              <h2>Signal mix</h2>
              <p>Which actions dominate this workspace.</p>
            </div>
            <span className="panel-icon">
              <Activity size={17} />
            </span>
          </header>

          <div className="signal-list">
            {(Object.keys(KIND_META) as ActivityKind[]).map((id) => {
              const meta = KIND_META[id]
              const Icon = meta.icon
              const value = counts.get(id) ?? 0
              return (
                <div className="signal-row" key={id}>
                  <span className={`signal-icon tone-${meta.tone}`}>
                    <Icon size={14} />
                  </span>
                  <span className="signal-label">{meta.label}</span>
                  <span className="signal-bar">
                    <span
                      className={`signal-fill tone-${meta.tone}`}
                      style={{ width: `${(value / maxKind) * 100}%` }}
                    />
                  </span>
                  <strong>{value}</strong>
                </div>
              )
            })}
          </div>

          <div className="signal-foot">
            <Badge tone="info">private to this browser</Badge>
            <p>
              Clearing the trail does not remove objects, buckets, or accounts. It only resets the
              local log.
            </p>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={clearOpen}
        title="Clear the activity trail?"
        confirmLabel="Clear history"
        onClose={() => setClearOpen(false)}
        onConfirm={confirmClear}
        message={
          <p>
            All {pluralize(catalog.activity.length, 'local event')} will be forgotten. Objects,
            buckets and accounts are not affected.
          </p>
        }
      />
    </div>
  )
}
