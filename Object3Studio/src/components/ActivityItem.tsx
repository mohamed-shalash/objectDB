import {
  ArrowDownToLine,
  Boxes,
  CloudUpload,
  LogIn,
  ShieldCheck,
  Sparkles,
  Trash,
  UserPlus,
} from 'lucide-react'
import type { ActivityEntry } from '../types'
import { formatRelative } from '../lib/format'

const ICONS = {
  upload: CloudUpload,
  download: ArrowDownToLine,
  delete: Trash,
  account: UserPlus,
  permission: ShieldCheck,
  signin: LogIn,
  bucket: Boxes,
  system: Sparkles,
} as const

export function ActivityItem({ entry, compact = false }: { entry: ActivityEntry; compact?: boolean }) {
  const Icon = ICONS[entry.kind] ?? Sparkles
  return (
    <li className={`activity-item ${compact ? 'is-compact' : ''}`}>
      <span className={`activity-icon tone-${entry.tone ?? 'info'}`}>
        <Icon size={15} />
      </span>
      <div className="activity-copy">
        <div className="activity-title">
          <strong>{entry.title}</strong>
          <time title={new Date(entry.at).toLocaleString()}>{formatRelative(entry.at)}</time>
        </div>
        {entry.detail ? <p>{entry.detail}</p> : null}
      </div>
    </li>
  )
}
