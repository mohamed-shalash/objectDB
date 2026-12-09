import { useMemo, useState, type FormEvent } from 'react'
import {
  Check,
  FingerprintPattern,
  KeyRound,
  Layers,
  LockKeyhole,
  LockKeyholeOpen,
  LockOpen,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash,
  Triangle,
  UserCog,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react'
import type { AccountDraft, KnownUser, UserProfile } from '../types'
import { useAuth } from '../context/AuthContext'
import { useCatalog } from '../context/CatalogContext'
import { useToast } from '../context/ToastContext'
import {
  addAuthorization,
  addPermission,
  createAccount,
  deleteUser,
  flattenProfile,
  getUser,
  isAdminProfile,
  removeAuthorization,
  removePermission,
  rotateUserSecret,
} from '../lib/adminApi'
import {
  forgetKnownUser,
  loadKnownUsers,
  rememberKnownUser,
} from '../lib/storage'
import { formatRelative } from '../lib/format'
import {
  Avatar,
  Badge,
  CopyButton,
  EmptyState,
  Field,
  Input,
  SecretInput,
  Spinner,
} from '../components/Common'
import { ConfirmDialog, Modal } from '../components/Modal'

type RemovalTarget =
  | { kind: 'pattern'; pattern: string }
  | { kind: 'permission'; pattern: string; authority: string }
  | null

function permissionTone(authority: string): 'violet' | 'success' | 'warn' | 'danger' | 'neutral' {
  if (authority === 'admin') return 'violet'
  if (authority === 'read') return 'success'
  if (authority === 'write') return 'warn'
  if (authority === 'delete') return 'danger'
  return 'neutral'
}

export function AccessPage() {
  const {
    session,
    operator,
    clockOffset,
    unlockOperator,
    lockOperator,
    updateSecret,
    signOut,
    refreshProfile,
  } = useAuth()
  const { log } = useCatalog()
  const toast = useToast()

  const [knownUsers, setKnownUsers] = useState<KnownUser[]>(() => loadKnownUsers())
  const [lookupKey, setLookupKey] = useState('')
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  const [operatorKey, setOperatorKey] = useState('admin')
  const [operatorSecret, setOperatorSecret] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)
  const [unlockError, setUnlockError] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [pattern, setPattern] = useState('*')
  const [permissions, setPermissions] = useState<string[]>(['read', 'write', 'delete'])
  const [grantAdmin, setGrantAdmin] = useState(false)
  const [createBusy, setCreateBusy] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ accessKey: string; secretKey: string } | null>(null)

  const [patternInput, setPatternInput] = useState('')
  const [authorityInput, setAuthorityInput] = useState('read')
  const [permissionPattern, setPermissionPattern] = useState('*')
  const [actionBusy, setActionBusy] = useState<string | null>(null)

  const [rotateOpen, setRotateOpen] = useState(false)
  const [rotatedSecret, setRotatedSecret] = useState<{ accessKey: string; secretKey: string } | null>(
    null,
  )
  const [removal, setRemoval] = useState<RemovalTarget>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const summary = useMemo(() => (profile ? flattenProfile(profile) : null), [profile])
  const selfSummary = useMemo(
    () =>
      session
        ? {
            permissions: session.permissions,
            patterns: session.patterns,
            isAdmin: session.isAdmin,
          }
        : null,
    [session],
  )

  const canManage = Boolean(operator)

  const refreshKnown = () => setKnownUsers(loadKnownUsers())

  const lookup = async (key: string) => {
    if (!operator) return
    const clean = key.trim()
    if (!clean) {
      setLookupError('Enter an access key to look up.')
      return
    }
    setLookupBusy(true)
    setLookupError(null)
    setRotatedSecret(null)
    try {
      const next = await getUser(operator, clean, clockOffset)
      setProfile(next)
      setLookupKey(clean)
      const info = flattenProfile(next)
      setPermissionPattern(info.patterns[0] ?? '*')
      setKnownUsers(
        rememberKnownUser({
          accessKey: next.accessKey,
          pattern: info.patterns[0] ?? '*',
          permissions: info.permissions,
          createdAt: Date.now(),
          note: 'synced from AdminAPI',
        }),
      )
    } catch (cause) {
      setProfile(null)
      setLookupError(cause instanceof Error ? cause.message : 'The account could not be loaded.')
    } finally {
      setLookupBusy(false)
    }
  }

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault()
    setUnlockError(null)
    setUnlockBusy(true)
    try {
      const next = await unlockOperator({ accessKey: operatorKey, secretKey: operatorSecret })
      toast.success('Operator unlocked', `Signed into the control plane as ${next.accessKey}`)
      setOperatorSecret('')
      log({
        kind: 'signin',
        title: 'Operator session unlocked',
        detail: 'AdminAPI is available for directory and policy changes.',
        tone: 'success',
      })
    } catch (cause) {
      setUnlockError(cause instanceof Error ? cause.message : 'The operator could not be unlocked.')
    } finally {
      setUnlockBusy(false)
    }
  }

  const togglePermission = (permission: string) => {
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission],
    )
  }

  const openCreate = () => {
    setNewKey('')
    setPattern('*')
    setPermissions(['read', 'write', 'delete'])
    setGrantAdmin(false)
    setCreateError(null)
    setCreated(null)
    setCreateOpen(true)
  }

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    if (!operator) return
    setCreateError(null)
    if (!newKey.trim()) {
      setCreateError('Give the account an access key.')
      return
    }
    if (!permissions.length && !(grantAdmin && pattern.trim() === '*')) {
      setCreateError('Grant at least one permission, or enable admin access.')
      return
    }
    setCreateBusy(true)
    try {
      const draft: AccountDraft = {
        accessKey: newKey.trim(),
        pattern: pattern.trim() || '*',
        permissions: [
          ...permissions,
          ...(grantAdmin && pattern.trim() === '*' ? ['admin'] : []),
        ],
      }
      const result = await createAccount(operator, draft, clockOffset)
      result.warnings.forEach((warning) => toast.warning('Provisioning note', warning))
      setCreated({ accessKey: result.accessKey, secretKey: result.secretKey })
      setKnownUsers(
        rememberKnownUser({
          accessKey: result.accessKey,
          pattern: draft.pattern,
          permissions: draft.permissions,
          createdAt: Date.now(),
          createdBy: operator.accessKey,
          note: `provisioned by ${operator.accessKey}`,
        }),
      )
      log({
        kind: 'account',
        title: `Created account ${result.accessKey}`,
        detail: `Pattern ${draft.pattern} · ${draft.permissions.join(', ') || 'no permissions'}`,
        tone: 'success',
      })
      toast.success('Account created', `Secret key for ${result.accessKey} is shown once.`)
      setLookupKey(result.accessKey)
      await lookup(result.accessKey)
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : 'Account creation failed.')
    } finally {
      setCreateBusy(false)
    }
  }

  const addPattern = async () => {
    if (!operator || !profile) return
    const clean = patternInput.trim()
    if (!clean) return
    setActionBusy('pattern')
    try {
      await addAuthorization(operator, profile.accessKey, clean, clockOffset)
      log({
        kind: 'permission',
        title: `Added pattern ${clean}`,
        detail: `for ${profile.accessKey}`,
        tone: 'info',
      })
      toast.success('Authorization added', `${profile.accessKey} can now use ${clean}`)
      setPatternInput('')
      await lookup(profile.accessKey)
    } catch (cause) {
      toast.error(
        'Could not add authorization',
        cause instanceof Error ? cause.message : 'Unknown error',
      )
    } finally {
      setActionBusy(null)
    }
  }

  const addAuthority = async () => {
    if (!operator || !profile) return
    const authority = authorityInput.trim()
    if (!authority) return
    setActionBusy('permission')
    try {
      await addPermission(operator, profile.accessKey, permissionPattern, authority, clockOffset)
      log({
        kind: 'permission',
        title: `Granted ${authority}`,
        detail: `${profile.accessKey} · pattern ${permissionPattern}`,
        tone: 'success',
      })
      toast.success('Permission granted', `${authority} on ${permissionPattern}`)
      await lookup(profile.accessKey)
    } catch (cause) {
      toast.error(
        'Could not grant permission',
        cause instanceof Error ? cause.message : 'Unknown error',
      )
    } finally {
      setActionBusy(null)
    }
  }

  const confirmRemoval = async () => {
    if (!operator || !profile || !removal) return
    setActionBusy('removal')
    try {
      if (removal.kind === 'pattern') {
        await removeAuthorization(operator, profile.accessKey, removal.pattern, clockOffset)
        toast.success('Authorization removed', `${removal.pattern} deleted`)
      } else {
        await removePermission(
          operator,
          profile.accessKey,
          removal.pattern,
          removal.authority,
          clockOffset,
        )
        toast.success('Permission revoked', `${removal.authority} on ${removal.pattern}`)
      }
      log({
        kind: 'permission',
        title:
          removal.kind === 'pattern'
            ? `Removed pattern ${removal.pattern}`
            : `Revoked ${removal.authority}`,
        detail: `from ${profile.accessKey}`,
        tone: 'warn',
      })
      setRemoval(null)
      await lookup(profile.accessKey)
    } catch (cause) {
      toast.error(
        'Policy change failed',
        cause instanceof Error ? cause.message : 'Unknown error',
      )
    } finally {
      setActionBusy(null)
    }
  }

  const handleRotate = async () => {
    if (!operator || !profile) return
    setActionBusy('rotate')
    try {
      const next = await rotateUserSecret(operator, profile.accessKey, clockOffset)
      if (session?.accessKey === next.accessKey) updateSecret(next.secretKey)
      log({
        kind: 'account',
        title: `Rotated secret for ${next.accessKey}`,
        detail: 'The previous secret key no longer signs valid requests.',
        tone: 'warn',
      })
      // lookup() clears the reveal panel, so refresh first and reveal after.
      await lookup(next.accessKey)
      setRotatedSecret(next)
      setRotateOpen(false)
      toast.success('Secret rotated', `Store the new secret for ${next.accessKey} now.`)
    } catch (cause) {
      toast.error(
        'Secret rotation failed',
        cause instanceof Error ? cause.message : 'Unknown error',
      )
    } finally {
      setActionBusy(null)
    }
  }

  const handleDelete = async () => {
    if (!operator || !profile) return
    setDeleteBusy(true)
    try {
      await deleteUser(operator, profile.accessKey, clockOffset)
      const key = profile.accessKey
      forgetKnownUser(key)
      refreshKnown()
      log({
        kind: 'account',
        title: `Deleted account ${key}`,
        detail: 'The control-plane account was removed.',
        tone: 'danger',
      })
      toast.success('Account deleted', key)
      setProfile(null)
      setDeleteOpen(false)
      if (session?.accessKey === key) {
        signOut()
      }
    } catch (cause) {
      toast.error('Delete failed', cause instanceof Error ? cause.message : 'Unknown error')
    } finally {
      setDeleteBusy(false)
    }
  }

  if (!session || !selfSummary) return null

  return (
    <div className="page access-page">
      <div className="page-head">
        <div className="page-head-copy">
          <span className="eyebrow">
            <ShieldCheck size={14} />
            Control plane
          </span>
          <h1>Access, clearly mapped.</h1>
          <p>
            Inspect identities, compose authorization patterns, and grant exactly the permissions
            each storage key needs — all through AdminAPI.
          </p>
        </div>
        <div className="page-head-actions">
          {session.isAdmin ? <Badge tone="violet">admin permission</Badge> : null}
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreate}
            disabled={!canManage}
            title={canManage ? 'Create an account' : 'Unlock an operator session first'}
          >
            <UserPlus size={16} />
            New account
          </button>
        </div>
      </div>

      <div className="access-grid">
        <section className="panel access-self span-2">
          <header className="panel-head">
            <div>
              <h2>Your access</h2>
              <p>The identity this browser is signing storage requests with.</p>
            </div>
            <Badge tone={selfSummary.isAdmin ? 'violet' : 'neutral'}>
              {selfSummary.isAdmin ? 'operator' : 'member'}
            </Badge>
          </header>

          <div className="identity-block">
            <Avatar name={session.accessKey} size={52} />
            <div className="identity-copy">
              <strong>{session.accessKey}</strong>
              <span>
                {selfSummary.patterns.length
                  ? selfSummary.patterns.join(' · ')
                  : 'No authorization pattern synced yet'}
              </span>
            </div>
            <div className="identity-actions">
              <CopyButton
                value={session.accessKey}
                label="Copy key"
                className="btn btn-ghost btn-sm"
              />
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void selfRefresh()}
              >
                <RefreshCw size={14} />
                Refresh
              </button>
            </div>
          </div>

          <div className="permission-chips">
            {(selfSummary.permissions.length
              ? selfSummary.permissions
              : ['no permissions synced']
            ).map((permission) => (
              <Badge key={permission} tone={permissionTone(permission)}>
                {permission}
              </Badge>
            ))}
          </div>

          <div className="pattern-strip">
            {(selfSummary.patterns.length ? selfSummary.patterns : ['*']).map((item) => (
              <code key={item}>
                <Layers size={12} />
                {item}
              </code>
            ))}
          </div>
        </section>

        <section className="panel operator-panel">
          <header className="panel-head">
            <div>
              <h2>Operator session</h2>
              <p>AdminAPI credentials used for provisioning and policy.</p>
            </div>
            <span className={`status-dot ${operator ? 'is-online' : 'is-offline'}`} />
          </header>

          {operator ? (
            <div className="operator-unlocked">
              <span className="operator-icon">
                <ShieldCheck size={20} />
              </span>
              <div>
                <strong>{operator.accessKey}</strong>
                <span>Unlocked · admin permission on *</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  lockOperator()
                  setProfile(null)
                  toast.info('Operator locked', 'Control-plane actions are now read-only.')
                }}
              >
                <LockKeyhole size={14} />
                Lock
              </button>
            </div>
          ) : (
            <form className="auth-form compact-form" onSubmit={handleUnlock}>
              {unlockError ? (
                <div className="alert alert-danger">
                  <Triangle size={15} />
                  <div>
                    <strong>Unlock failed</strong>
                    <p>{unlockError}</p>
                  </div>
                </div>
              ) : null}
              <Field label="Operator access key">
                <Input
                  icon={<UserRound size={15} />}
                  value={operatorKey}
                  onChange={(event) => setOperatorKey(event.target.value)}
                  placeholder="admin"
                  spellCheck={false}
                />
              </Field>
              <Field label="Operator secret">
                <SecretInput
                  icon={<FingerprintPattern size={15} />}
                  value={operatorSecret}
                  onChange={setOperatorSecret}
                  placeholder="admin-secret"
                />
              </Field>
              <button type="submit" className="btn btn-primary btn-block" disabled={unlockBusy}>
                {unlockBusy ? <Spinner size={15} /> : <LockOpen size={15} />}
                Unlock control plane
              </button>
            </form>
          )}

          <div className="operator-footnote">
            <LockKeyholeOpen size={14} />
            <p>
              Operator credentials live in <code>sessionStorage</code> for this tab only. They are
              never written into the catalog.
            </p>
          </div>
        </section>

        <section className="panel directory-panel span-2">
          <header className="panel-head">
            <div>
              <h2>Account directory</h2>
              <p>Look up a key, or pick one this browser has seen before.</p>
            </div>
            <span className="panel-icon">
              <Users size={17} />
            </span>
          </header>

          <form
            className="directory-search"
            onSubmit={(event) => {
              event.preventDefault()
              void lookup(lookupKey)
            }}
          >
            <Input
              icon={<Search size={16} />}
              value={lookupKey}
              onChange={(event) => setLookupKey(event.target.value)}
              placeholder="Access key to inspect, e.g. sara"
              spellCheck={false}
              disabled={!canManage}
            />
            <button
              type="submit"
              className="btn btn-outline"
              disabled={!canManage || lookupBusy}
            >
              {lookupBusy ? <Spinner size={15} /> : <Search size={15} />}
              Look up
            </button>
          </form>

          {lookupError ? (
            <div className="alert alert-danger">
              <Triangle size={16} />
              <div>
                <strong>Not found</strong>
                <p>{lookupError}</p>
              </div>
            </div>
          ) : null}

          {knownUsers.length ? (
            <div className="known-users">
              {knownUsers.map((user) => (
                <button
                  key={user.accessKey}
                  type="button"
                  className={`known-user ${profile?.accessKey === user.accessKey ? 'is-active' : ''}`}
                  onClick={() => {
                    setLookupKey(user.accessKey)
                    void lookup(user.accessKey)
                  }}
                  disabled={!canManage}
                >
                  <Avatar name={user.accessKey} size={30} />
                  <span>
                    <strong>{user.accessKey}</strong>
                    <em>{user.pattern ?? '*'} · {user.permissions.join(', ') || 'no permissions'}</em>
                  </span>
                  <time>{formatRelative(user.createdAt)}</time>
                </button>
              ))}
            </div>
          ) : (
            <p className="soft-empty">
              No known accounts yet. Create one, or look up a key from your control plane.
            </p>
          )}

          {profile && summary ? (
            <div className="account-sheet">
              <div className="account-sheet-head">
                <Avatar name={profile.accessKey} size={44} />
                <div>
                  <h3>{profile.accessKey}</h3>
                  <p>
                    {isAdminProfile(profile) ? 'Full control-plane operator' : 'Storage account'} ·{' '}
                    {profile.active ? 'active' : 'inactive'}
                  </p>
                </div>
                <Badge tone={isAdminProfile(profile) ? 'violet' : 'success'}>
                  {profile.active ? 'active' : 'inactive'}
                </Badge>
                <div className="account-sheet-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setRotateOpen(true)}
                    disabled={actionBusy !== null}
                  >
                    <KeyRound size={14} />
                    Rotate secret
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setDeleteOpen(true)}
                    disabled={actionBusy !== null}
                  >
                    <Trash size={14} />
                    Delete
                  </button>
                </div>
              </div>

              {rotatedSecret && rotatedSecret.accessKey === profile.accessKey ? (
                <div className="secret-reveal">
                  <span className="secret-reveal-icon">
                    <Check size={16} />
                  </span>
                  <div>
                    <strong>New secret key</strong>
                    <p>This is the only time the new secret is available. Save it now.</p>
                    <code>{rotatedSecret.secretKey}</code>
                  </div>
                  <CopyButton
                    value={rotatedSecret.secretKey}
                    label="Copy secret"
                    className="btn btn-outline btn-sm"
                  />
                </div>
              ) : null}

              <div className="policy-list">
                {profile.authorities.length === 0 ? (
                  <p className="soft-empty">
                    This account has no authorization patterns yet. Add one to let it sign
                    storage requests.
                  </p>
                ) : (
                  profile.authorities.map((policy) => (
                    <div className="policy-card" key={policy.pattern}>
                      <div className="policy-head">
                        <code>
                          <Layers size={13} />
                          {policy.pattern}
                        </code>
                        <span>{policy.authorities.length} permissions</span>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm icon-btn-danger"
                          title="Remove this pattern"
                          onClick={() => setRemoval({ kind: 'pattern', pattern: policy.pattern })}
                          disabled={actionBusy !== null}
                        >
                          <Trash size={13} />
                        </button>
                      </div>
                      <div className="policy-perms">
                        {policy.authorities.length === 0 ? (
                          <span className="muted-dash">no permissions</span>
                        ) : (
                          policy.authorities.map((authority) => (
                            <span className="perm-chip" key={authority}>
                              <Badge tone={permissionTone(authority)}>{authority}</Badge>
                              <button
                                type="button"
                                className="perm-remove"
                                title={`Revoke ${authority}`}
                                onClick={() =>
                                  setRemoval({
                                    kind: 'permission',
                                    pattern: policy.pattern,
                                    authority,
                                  })
                                }
                                disabled={actionBusy !== null}
                              >
                                <ShieldOff size={12} />
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <EmptyState
              compact
              icon={<UserCog size={24} />}
              title={canManage ? 'Select an account' : 'Operator access required'}
              description={
                canManage
                  ? 'Choose a known access key above, or search the control plane for another one.'
                  : 'Unlock an operator session to inspect and manage accounts.'
              }
            />
          )}
        </section>

        <section className="panel policy-composer">
          <header className="panel-head">
            <div>
              <h2>Policy composer</h2>
              <p>{profile ? `Editing ${profile.accessKey}` : 'Select an account to edit.'}</p>
            </div>
            <span className="panel-icon">
              <Shield size={17} />
            </span>
          </header>

          {profile ? (
            <>
              <div className="policy-form">
                <Field label="Add authorization pattern" hint="For example photos/* or team-assets.">
                  <div className="inline-form">
                    <Input
                      icon={<Layers size={15} />}
                      value={patternInput}
                      onChange={(event) => setPatternInput(event.target.value)}
                      placeholder="photos/*"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void addPattern()}
                      disabled={!patternInput.trim() || actionBusy !== null}
                    >
                      <Plus size={14} />
                      Add
                    </button>
                  </div>
                </Field>

                <Field label="Grant permission">
                  <div className="permission-grant">
                    <select
                      className="input"
                      value={permissionPattern}
                      onChange={(event) => setPermissionPattern(event.target.value)}
                    >
                      {summary?.patterns.length ? (
                        summary.patterns.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))
                      ) : (
                        <option value="*">*</option>
                      )}
                    </select>
                    <select
                      className="input"
                      value={authorityInput}
                      onChange={(event) => setAuthorityInput(event.target.value)}
                    >
                      <option value="read">read</option>
                      <option value="write">write</option>
                      <option value="delete">delete</option>
                      <option value="admin">admin</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void addAuthority()}
                      disabled={actionBusy !== null}
                    >
                      {actionBusy === 'permission' ? <Spinner size={14} /> : <ShieldCheck size={14} />}
                      Grant
                    </button>
                  </div>
                </Field>
              </div>

              <div className="policy-summary">
                <span>
                  <ShieldCheck size={14} /> {summary?.permissions.length ?? 0} permissions
                </span>
                <span>
                  <Layers size={14} /> {summary?.patterns.length ?? 0} patterns
                </span>
                <span>
                  <UserCog size={14} /> {isAdminProfile(profile) ? 'operator' : 'member'}
                </span>
              </div>
            </>
          ) : (
            <p className="soft-empty">
              Policies appear here once you look up an account. Every permission is scoped to one
              authorization pattern.
            </p>
          )}
        </section>
      </div>

      <Modal
        open={createOpen}
        onClose={() => {
          if (createBusy) return
          setCreateOpen(false)
        }}
        title={created ? 'Account provisioned' : 'Create a storage account'}
        subtitle={
          created
            ? 'Hand the secret key to its owner. It will not be shown again.'
            : 'AdminAPI creates the key pair and the first authorization pattern.'
        }
        icon={created ? <Check size={19} /> : <UserPlus size={19} />}
        size="md"
        footer={
          created ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(false)}>
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setCreateOpen(false)}
                disabled={createBusy}
              >
                Cancel
              </button>
              <button type="submit" form="account-form" className="btn btn-primary" disabled={createBusy}>
                {createBusy ? <Spinner size={15} /> : <UserPlus size={15} />}
                Create account
              </button>
            </>
          )
        }
      >
        {created ? (
          <div className="created-panel">
            <div className="created-head">
              <span className="created-check">
                <Check size={16} />
              </span>
              <div>
                <strong>{created.accessKey}</strong>
                <p>The account is ready. Copy the secret before closing this dialog.</p>
              </div>
            </div>
            <div className="created-field">
              <span>Access key</span>
              <code>{created.accessKey}</code>
              <CopyButton value={created.accessKey} label="Copy" />
            </div>
            <div className="created-field">
              <span>Secret key</span>
              <code>{created.secretKey}</code>
              <CopyButton value={created.secretKey} label="Copy secret" />
            </div>
            <p className="modal-note">
              The new account can sign in immediately. Rotate its secret from the account sheet if
              it is ever exposed.
            </p>
          </div>
        ) : (
          <form id="account-form" className="modal-form" onSubmit={handleCreate}>
            {createError ? (
              <div className="alert alert-danger">
                <Triangle size={16} />
                <div>
                  <strong>Account not created</strong>
                  <p>{createError}</p>
                </div>
              </div>
            ) : null}

            <div className="field-grid">
              <Field label="Access key" hint="Example: sara, acme-team, reporting-bot.">
                <Input
                  icon={<UserRound size={15} />}
                  value={newKey}
                  onChange={(event) => setNewKey(event.target.value)}
                  placeholder="e.g. sara"
                  spellCheck={false}
                  autoFocus
                />
              </Field>
              <Field label="Authorization pattern" hint="Use * for every bucket and key.">
                <Input
                  icon={<Layers size={15} />}
                  value={pattern}
                  onChange={(event) => setPattern(event.target.value)}
                  placeholder="*"
                  spellCheck={false}
                />
              </Field>
            </div>

            <div className="permission-picker">
              <span className="permission-picker-label">Permissions</span>
              <div className="permission-options">
                {[
                  { id: 'read', label: 'Read', hint: 'GET + HEAD' },
                  { id: 'write', label: 'Write', hint: 'PUT + POST' },
                  { id: 'delete', label: 'Delete', hint: 'DELETE' },
                ].map((option) => {
                  const selected = permissions.includes(option.id)
                  return (
                    <button
                      type="button"
                      key={option.id}
                      className={`permission-choice ${selected ? 'is-selected' : ''}`}
                      onClick={() => togglePermission(option.id)}
                    >
                      <span className="permission-check">
                        {selected ? <Check size={12} /> : null}
                      </span>
                      <span>
                        <strong>{option.label}</strong>
                        <em>{option.hint}</em>
                      </span>
                    </button>
                  )
                })}
              </div>
              <label className={`permission-admin ${grantAdmin ? 'is-selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={grantAdmin}
                  onChange={(event) => setGrantAdmin(event.target.checked)}
                  disabled={pattern.trim() !== '*'}
                />
                <span>
                  <strong>Grant admin</strong>
                  <em>
                    Full control-plane access. Requires the <code>*</code> pattern.
                  </em>
                </span>
              </label>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={rotateOpen}
        title="Rotate this secret key?"
        confirmLabel="Rotate secret"
        tone="primary"
        loading={actionBusy === 'rotate'}
        onClose={() => setRotateOpen(false)}
        onConfirm={() => void handleRotate()}
        message={
          <p>
            A new secret will replace the current one for{' '}
            <strong>{profile?.accessKey}</strong>. Existing integrations using the old secret will
            stop signing valid requests.
          </p>
        }
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this account?"
        confirmLabel="Delete account"
        loading={deleteBusy}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
        message={
          <p>
            <strong>{profile?.accessKey}</strong> will be removed from AdminAPI. This cannot be
            undone, and the account will lose access immediately.
          </p>
        }
      />

      <ConfirmDialog
        open={removal !== null}
        title={removal?.kind === 'pattern' ? 'Remove authorization pattern?' : 'Revoke permission?'}
        confirmLabel={removal?.kind === 'pattern' ? 'Remove pattern' : 'Revoke'}
        loading={actionBusy === 'removal'}
        onClose={() => setRemoval(null)}
        onConfirm={() => void confirmRemoval()}
        message={
          removal ? (
            <p>
              {removal.kind === 'pattern' ? (
                <>
                  Remove <code>{removal.pattern}</code> and every permission attached to it from{' '}
                  <strong>{profile?.accessKey}</strong>?
                </>
              ) : (
                <>
                  Revoke <strong>{removal.authority}</strong> on <code>{removal.pattern}</code> from{' '}
                  <strong>{profile?.accessKey}</strong>?
                </>
              )}
            </p>
          ) : null
        }
      />
    </div>
  )

  async function selfRefresh() {
    try {
      await refreshProfile()
      setKnownUsers(loadKnownUsers())
      toast.success('Profile refreshed', 'Your session now mirrors AdminAPI.')
    } catch (cause) {
      toast.error(
        'Refresh failed',
        cause instanceof Error ? cause.message : 'The profile could not be refreshed.',
      )
    }
  }
}
