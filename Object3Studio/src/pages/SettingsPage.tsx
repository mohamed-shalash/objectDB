import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  Boxes,
  Check,
  Clock,
  CloudUpload,
  Database,
  Eye,
  EyeOff,
  FingerprintPattern,
  Globe,
  HardDrive,
  KeyRound,
  Layers,
  LockKeyhole,
  LogOut,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  ShieldCheck,
  Trash,
  Triangle,
  Users,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useCatalog } from '../context/CatalogContext'
import { useToast } from '../context/ToastContext'
import { APP_CONFIG } from '../lib/config'
import { loadKnownUsers, forgetKnownUser } from '../lib/storage'
import { formatBytes, formatDate, pluralize } from '../lib/format'
import { Badge, CopyButton, Logo, Spinner } from '../components/Common'
import { ConfirmDialog } from '../components/Modal'
import { ServiceStatus, useServiceHealth } from '../components/ServiceStatus'

type ConfirmKind = 'catalog' | 'history' | 'users' | 'signout' | null

export function SettingsPage() {
  const { session, operator, clockOffset, refreshProfile, signOut } = useAuth()
  const { catalog, stats, resetCatalog, clearHistory } = useCatalog()
  const toast = useToast()
  const navigate = useNavigate()
  const health = useServiceHealth()

  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [knownCount, setKnownCount] = useState(() => loadKnownUsers().length)
  const [secretVisible, setSecretVisible] = useState(false)

  if (!session) return null

  const onRefresh = async () => {
    setBusy('profile')
    try {
      await refreshProfile()
      toast.success('Session refreshed', 'Permissions now mirror AdminAPI.')
    } catch (cause) {
      toast.error(
        'Refresh failed',
        cause instanceof Error ? cause.message : 'The profile could not be refreshed.',
      )
    } finally {
      setBusy(null)
    }
  }

  const onConfirm = () => {
    if (confirmKind === 'catalog') {
      resetCatalog()
      toast.info('Catalog reset', 'Objects and buckets were removed from this browser only.')
    }
    if (confirmKind === 'history') {
      clearHistory()
      toast.info('Activity cleared', 'The local trail is empty.')
    }
    if (confirmKind === 'users') {
      for (const user of loadKnownUsers()) forgetKnownUser(user.accessKey)
      setKnownCount(0)
      toast.info('Known accounts removed', 'The local directory cache is empty.')
    }
    if (confirmKind === 'signout') {
      signOut()
      navigate('/')
      return
    }
    setConfirmKind(null)
  }

  const confirmation = {
    catalog: {
      title: 'Reset the local catalog?',
      label: 'Reset catalog',
      message: (
        <p>
          All {pluralize(stats.versions, 'catalog version')} and {pluralize(stats.buckets, 'bucket')}{' '}
          will disappear from this browser. Objects on ObjectStoreDB are not touched.
        </p>
      ),
    },
    history: {
      title: 'Clear the activity trail?',
      label: 'Clear history',
      message: <p>Only the local log is erased. Objects, buckets and accounts remain.</p>,
    },
    users: {
      title: 'Remove known accounts?',
      label: 'Remove cache',
      message: (
        <p>
          The local directory cache is cleared. Accounts in AdminAPI are not modified, and you can
          look them up again later.
        </p>
      ),
    },
    signout: {
      title: 'Sign out of Object3 Studio?',
      label: 'Sign out',
      message: (
        <p>
          The session secret will be removed from this browser. Nothing is deleted from your
          storage engine.
        </p>
      ),
    },
  } as const

  const active = confirmKind ? confirmation[confirmKind] : null

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div className="page-head-copy">
          <span className="eyebrow">
            <Settings size={14} />
            Workspace settings
          </span>
          <h1>Make it yours.</h1>
          <p>
            Session details, local data controls, and the live wiring between this front-end and
            your two services.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-outline" onClick={() => void onRefresh()} disabled={busy !== null}>
            {busy === 'profile' ? <Spinner size={15} /> : <RefreshCw size={15} />}
            Refresh profile
          </button>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/app/access')}>
            <ShieldCheck size={15} />
            Access control
          </button>
        </div>
      </div>

      <div className="settings-grid">
        <section className="panel span-2">
          <header className="panel-head">
            <div>
              <h2>This session</h2>
              <p>The credentials and clock this tab signs requests with.</p>
            </div>
            <Badge tone={session.isAdmin ? 'violet' : 'neutral'}>
              {session.isAdmin ? 'operator' : 'member'}
            </Badge>
          </header>

          <div className="settings-identity">
            <span className="settings-avatar">
              <FingerprintPattern size={24} />
            </span>
            <div>
              <strong>{session.accessKey}</strong>
              <span>
                Signed in {formatDate(session.signedInAt)} ·{' '}
                {session.remember ? 'remembered in localStorage' : 'this browser session only'}
              </span>
            </div>
            <CopyButton value={session.accessKey} label="Copy access key" className="btn btn-ghost btn-sm" />
          </div>

          <div className="settings-rows">
            <div className="settings-row">
              <div>
                <span>Secret key</span>
                <code className="secret-value">
                  {secretVisible ? session.secretKey : '••••••••••••••••••••••••'}
                </code>
              </div>
              <div className="settings-row-actions">
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  onClick={() => setSecretVisible((current) => !current)}
                  title={secretVisible ? 'Hide secret' : 'Reveal secret'}
                >
                  {secretVisible ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
                <CopyButton value={session.secretKey} label="Copy" className="btn btn-ghost btn-sm" />
              </div>
            </div>

            <div className="settings-row">
              <div>
                <span>Authorization bits</span>
                <div className="permission-chips">
                  {(session.permissions.length ? session.permissions : ['not synced']).map(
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
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => navigate('/app/access')}
              >
                <KeyRound size={14} />
                Rotate secret
              </button>
            </div>

            <div className="settings-row">
              <div>
                <span>Clock offset</span>
                <code>{clockOffset >= 0 ? '+' : ''}{Math.round(clockOffset / 1000)}s</code>
              </div>
              <span className="settings-hint">
                <Clock size={13} /> synced with AdminAPI to keep SigV4 inside the 15-minute window
              </span>
            </div>

            <div className="settings-row">
              <div>
                <span>Operator session</span>
                <code>{operator ? `${operator.accessKey} unlocked` : 'locked — read-only control plane'}</code>
              </div>
              {operator ? (
                <Badge tone="success" dot>
                  unlocked
                </Badge>
              ) : (
                <Badge tone="neutral">locked</Badge>
              )}
            </div>
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>Live services</h2>
              <p>Health probes through the Vite proxy.</p>
            </div>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={() => void health.refresh()}
              title="Check services now"
            >
              {health.checking ? <Spinner size={14} /> : <RefreshCw size={14} />}
            </button>
          </header>

          <ServiceStatus detailed />

          <div className="health-rows">
            <div className="health-row">
              <span>
                <Database size={14} /> ObjectStoreDB
              </span>
              <Badge tone={health.s3?.online ? 'success' : health.s3 ? 'danger' : 'neutral'} dot>
                {health.s3 ? `${health.s3.online ? 'online' : 'offline'} · ${health.s3.latency}ms` : 'checking'}
              </Badge>
            </div>
            <div className="health-row">
              <span>
                <Server size={14} /> AdminAPI
              </span>
              <Badge tone={health.admin?.online ? 'success' : health.admin ? 'danger' : 'neutral'} dot>
                {health.admin ? `${health.admin.online ? 'online' : 'offline'} · ${health.admin.latency}ms` : 'checking'}
              </Badge>
            </div>
            <div className="health-row">
              <span>
                <Activity size={14} /> Last probe
              </span>
              <span className="settings-hint">
                {health.lastChecked ? formatDate(health.lastChecked) : 'not yet'}
              </span>
            </div>
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>Local data</h2>
              <p>What this browser remembers.</p>
            </div>
            <span className="panel-icon">
              <HardDrive size={17} />
            </span>
          </header>

          <div className="local-stats">
            <div>
              <span>
                <Layers size={14} /> Catalog versions
              </span>
              <strong>{stats.versions}</strong>
            </div>
            <div>
              <span>
                <Boxes size={14} /> Buckets
              </span>
              <strong>{stats.buckets}</strong>
            </div>
            <div>
              <span>
                <Activity size={14} /> Activity events
              </span>
              <strong>{catalog.activity.length}</strong>
            </div>
            <div>
              <span>
                <Users size={14} /> Known accounts
              </span>
              <strong>{knownCount}</strong>
            </div>
            <div className="local-stats-wide">
              <span>
                <CloudUpload size={14} /> Tracked footprint
              </span>
              <strong>{formatBytes(stats.totalSize)}</strong>
            </div>
          </div>

          <div className="settings-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmKind('history')}>
              <RotateCcw size={14} />
              Clear activity
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmKind('users')}>
              <Users size={14} />
              Remove known accounts
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmKind('catalog')}>
              <Trash size={14} />
              Reset catalog
            </button>
          </div>

          <p className="settings-note">
            <Triangle size={13} />
            Local data lives only in this browser profile. A different browser or a cleared
            storage area starts a fresh catalog.
          </p>
        </section>

        <section className="panel span-2">
          <header className="panel-head">
            <div>
              <h2>Connection wiring</h2>
              <p>Exactly where the browser sends signed traffic.</p>
            </div>
            <span className="panel-icon">
              <Globe size={17} />
            </span>
          </header>

          <div className="connection-table">
            <div className="connection-row">
              <span className="connection-key">
                <Database size={14} /> Storage endpoint
              </span>
              <code>{APP_CONFIG.s3Endpoint}</code>
              <CopyButton value={APP_CONFIG.s3Endpoint} label="Copy" className="btn btn-ghost btn-sm" />
            </div>
            <div className="connection-row">
              <span className="connection-key">
                <ShieldCheck size={14} /> SigV4 signing host
              </span>
              <code>{APP_CONFIG.signHost}</code>
              <CopyButton value={APP_CONFIG.signHost} label="Copy" className="btn btn-ghost btn-sm" />
            </div>
            <div className="connection-row">
              <span className="connection-key">
                <Server size={14} /> Admin endpoint
              </span>
              <code>{APP_CONFIG.adminEndpoint}</code>
              <CopyButton value={APP_CONFIG.adminEndpoint} label="Copy" className="btn btn-ghost btn-sm" />
            </div>
            <div className="connection-row">
              <span className="connection-key">
                <Layers size={14} /> Signing region
              </span>
              <code>{APP_CONFIG.region}</code>
              <Badge tone="info">{APP_CONFIG.service}</Badge>
            </div>
            <div className="connection-row">
              <span className="connection-key">
                <Globe size={14} /> Browser routes
              </span>
              <code>{APP_CONFIG.s3Proxy}</code>
              <code>{APP_CONFIG.adminProxy}</code>
            </div>
          </div>

          <div className="info-tiles settings-info">
            <div className="info-tile">
              <span>
                <LockKeyhole size={15} />
              </span>
              <div>
                <strong>Proxy, not CORS</strong>
                <p>Vite forwards both prefixes to your Spring services so the browser stays on one origin.</p>
              </div>
            </div>
            <div className="info-tile">
              <span>
                <Check size={15} />
              </span>
              <div>
                <strong>Signed locally</strong>
                <p>SigV4 signatures and AdminAPI HMACs are computed with WebCrypto in this tab.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="panel danger-panel">
          <header className="panel-head">
            <div>
              <h2>Session</h2>
              <p>Leave this workspace safely.</p>
            </div>
            <span className="panel-icon">
              <LogOut size={17} />
            </span>
          </header>
          <p className="settings-note">
            Signing out clears the secret from this browser and returns you to the entry screen.
          </p>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmKind('signout')}>
            <LogOut size={15} />
            Sign out
          </button>
        </section>

        <section className="panel about-panel span-3">
          <Logo size="md" />
          <div className="about-copy">
            <strong>Object3 Studio</strong>
            <p>
              A local-first front-end for the Object3 Spring services. Built with React, TypeScript,
              WebCrypto and a hand-written aurora design system.
            </p>
          </div>
          <div className="about-badges">
            <Badge tone="success">SigV4</Badge>
            <Badge tone="info">multipart</Badge>
            <Badge tone="violet">versions</Badge>
            <Badge tone="neutral">self-hosted</Badge>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmKind !== null}
        title={active?.title ?? ''}
        confirmLabel={active?.label}
        tone={confirmKind === 'signout' || confirmKind === 'catalog' ? 'danger' : 'primary'}
        onClose={() => setConfirmKind(null)}
        onConfirm={onConfirm}
        message={active?.message ?? null}
      />
    </div>
  )
}
