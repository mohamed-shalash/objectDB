import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { Link } from 'react-router-dom'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  File,
  FileArchive,
  FileCode,
  FileImage,
  FileMusic,
  FileText,
  FileVideoCamera,
  Loader,
} from 'lucide-react'
import type { FileKind } from '../lib/files'
import { copyText } from '../lib/files'

export function Logo({
  compact = false,
  to,
  size = 'md',
}: {
  compact?: boolean
  to?: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const inner = (
    <>
      <span className={`brand-mark brand-mark-${size}`}>
        <img src="/logo.png" alt="" />
      </span>
      {!compact ? (
        <span className="brand-type">
          <strong>Object3</strong>
          <span>Studio</span>
        </span>
      ) : null}
    </>
  )
  if (to) {
    return (
      <Link className="brand" to={to}>
        {inner}
      </Link>
    )
  }
  return <div className="brand">{inner}</div>
}

export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <Loader className={`spin ${className}`} size={size} aria-hidden="true" />
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className = '',
}: {
  label?: string
  hint?: ReactNode
  error?: ReactNode
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`field ${className}`}>
      {label ? (
        <label className="field-label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  )
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: ReactNode
  trailing?: ReactNode
  invalid?: boolean
}

export function Input({ icon, trailing, invalid, className = '', ...props }: InputProps) {
  return (
    <div className={`input-shell ${invalid ? 'is-invalid' : ''} ${className}`}>
      {icon ? <span className="input-icon">{icon}</span> : null}
      <input className="input" {...props} />
      {trailing ? <span className="input-trailing">{trailing}</span> : null}
    </div>
  )
}

export function SecretInput({
  value,
  onChange,
  placeholder,
  autoComplete = 'off',
  id,
  icon,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  autoComplete?: string
  id?: string
  icon?: ReactNode
}) {
  const [visible, setVisible] = useState(false)
  return (
    <Input
      id={id}
      type={visible ? 'text' : 'password'}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      autoComplete={autoComplete}
      spellCheck={false}
      icon={icon}
      trailing={
        <button
          type="button"
          className="input-reveal"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide secret' : 'Show secret'}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      }
    />
  )
}

export type BadgeTone = 'neutral' | 'success' | 'info' | 'warn' | 'danger' | 'violet'

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
  className = '',
}: {
  children: ReactNode
  tone?: BadgeTone
  dot?: boolean
  className?: string
}) {
  return (
    <span className={`badge badge-${tone} ${className}`}>
      {dot ? <span className="badge-dot" /> : null}
      {children}
    </span>
  )
}

export function CopyButton({
  value,
  label = 'Copy',
  className = 'btn btn-ghost btn-sm',
  onCopied,
}: {
  value: string
  label?: string
  className?: string
  onCopied?: () => void
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await copyText(value)
      setCopied(true)
      onCopied?.()
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button type="button" className={className} onClick={copy} title={`Copy ${label.toLowerCase()}`}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? 'Copied' : label}
    </button>
  )
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  let hash = 0
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 33 + name.charCodeAt(index)) >>> 0
  }
  const tone = hash % 6
  return (
    <span
      className={`avatar avatar-tone-${tone}`}
      style={{ width: size, height: size, fontSize: Math.max(12, size * 0.36) }}
      aria-hidden="true"
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  )
}

const KIND_ICONS = {
  image: FileImage,
  video: FileVideoCamera,
  audio: FileMusic,
  pdf: FileText,
  archive: FileArchive,
  code: FileCode,
  text: FileText,
  sheet: FileText,
  doc: FileText,
  other: File,
} as const

export function ObjectGlyph({ kind, size = 22 }: { kind: FileKind; size?: number }) {
  const Icon = KIND_ICONS[kind]
  return (
    <span className={`object-glyph glyph-${kind}`}>
      <Icon size={size} strokeWidth={1.7} />
    </span>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={`empty-state ${compact ? 'empty-state-compact' : ''}`}>
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  const id = useId()
  return (
    <label className={`switch ${disabled ? 'is-disabled' : ''}`} htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-track">
        <span className="switch-thumb" />
      </span>
      <span className="switch-label">{label}</span>
    </label>
  )
}

export function InlineStat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="inline-stat">
      <span className="inline-stat-icon">{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  )
}
