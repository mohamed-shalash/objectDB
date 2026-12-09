import { useEffect, useState, type FormEvent } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Boxes,
  CloudUpload,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useCatalog } from '../context/CatalogContext'
import { useTransfers } from '../context/TransferContext'
import { formatBytes, pluralize } from '../lib/format'
import { Avatar, Badge, Logo } from './Common'
import { ServiceStatus } from './ServiceStatus'
import { UploadTray } from './UploadTray'

const NAV = [
  {
    label: 'Workspace',
    items: [
      { to: '/app/overview', label: 'Overview', icon: LayoutDashboard },
      { to: '/app/files', label: 'Objects', icon: FolderOpen },
      { to: '/app/buckets', label: 'Buckets', icon: Boxes },
    ],
  },
  {
    label: 'Control plane',
    items: [
      { to: '/app/access', label: 'Access', icon: ShieldCheck },
      { to: '/app/activity', label: 'Activity', icon: Activity },
    ],
  },
  {
    label: 'System',
    items: [{ to: '/app/settings', label: 'Settings', icon: Settings }],
  },
]

const TITLES: Record<string, string> = {
  '/app/overview': 'Overview',
  '/app/files': 'Objects',
  '/app/buckets': 'Buckets',
  '/app/access': 'Access control',
  '/app/activity': 'Activity',
  '/app/settings': 'Settings',
}

export function AppShell() {
  const { session, signOut, clockOffset } = useAuth()
  const { stats } = useCatalog()
  const { busy } = useTransfers()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  const onSearch = (event: FormEvent) => {
    event.preventDefault()
    const clean = query.trim()
    navigate(clean ? `/app/files?q=${encodeURIComponent(clean)}` : '/app/files')
  }

  const handleSignOut = () => {
    if (busy && !window.confirm('Uploads are still running. Sign out anyway?')) return
    signOut()
    navigate('/')
  }

  if (!session) return null

  const pageTitle = TITLES[location.pathname] ?? 'Workspace'
  const adminBadge = session.isAdmin ? (
    <Badge tone="violet">admin</Badge>
  ) : (
    <Badge tone="neutral">member</Badge>
  )

  return (
    <div className="app-shell">
      <div className="ambient" aria-hidden="true">
        <span className="ambient-orb ambient-orb-1" />
        <span className="ambient-orb ambient-orb-2" />
        <span className="ambient-orb ambient-orb-3" />
        <span className="ambient-grid" />
      </div>

      <button
        type="button"
        className={`sidebar-scrim ${mobileOpen ? 'is-visible' : ''}`}
        aria-label="Close navigation"
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`}>
        <div className="sidebar-top">
          <Logo to="/app/overview" />
          <button
            type="button"
            className="icon-btn sidebar-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <Menu size={18} />
          </button>
        </div>

        <div className="account-pill">
          <Avatar name={session.accessKey} size={38} />
          <div className="account-pill-copy">
            <strong>{session.accessKey}</strong>
            <span>{session.isAdmin ? 'Operator workspace' : 'Personal workspace'}</span>
          </div>
          {adminBadge}
        </div>

        <nav className="nav">
          {NAV.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-label">{group.label}</span>
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) => `nav-link ${isActive ? 'is-active' : ''}`}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                    {item.to === '/app/files' && stats.versions > 0 ? (
                      <em className="nav-count">{stats.versions}</em>
                    ) : null}
                    {item.to === '/app/access' && session.isAdmin ? (
                      <em className="nav-dot" title="You have admin access" />
                    ) : null}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className="usage-card">
          <div className="usage-card-head">
            <span className="usage-icon">
              <Sparkles size={15} />
            </span>
            <span>Local catalog</span>
          </div>
          <strong>{formatBytes(stats.totalSize)}</strong>
          <p>
            {pluralize(stats.versions, 'version')} across {pluralize(stats.buckets, 'bucket')}
          </p>
          <div className="usage-bar">
            <span style={{ width: `${Math.min(100, stats.versions * 4 + 6)}%` }} />
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <Avatar name={session.accessKey} size={32} />
            <div>
              <strong>{session.accessKey}</strong>
              <span>{session.isAdmin ? 'Admin permission' : 'Storage key'}</span>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={handleSignOut}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn topbar-menu"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>
            <div className="breadcrumb">
              <span>Workspace</span>
              <i>/</i>
              <strong>{pageTitle}</strong>
            </div>
          </div>

          <form className="topbar-search" onSubmit={onSearch} role="search">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search objects by name or key…"
              aria-label="Search objects"
            />
            <kbd>↵</kbd>
          </form>

          <div className="topbar-right">
            <div className="topbar-status">
              <ServiceStatus />
            </div>
            <span className="clock-offset" title="Time offset synced with AdminAPI">
              Δ {clockOffset >= 0 ? '+' : ''}
              {Math.round(clockOffset / 1000)}s
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm topbar-upload"
              onClick={() => navigate('/app/files?upload=1')}
            >
              <CloudUpload size={16} />
              Upload
            </button>
          </div>
        </header>

        <main className="page-wrap">
          <Outlet />
        </main>
      </div>

      <UploadTray />
    </div>
  )
}
