import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  CloudUpload,
  FingerprintPattern,
  Gauge,
  KeyRound,
  Layers,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Triangle,
  UserPlus,
  UserRound,
} from 'lucide-react'
import type { AccountDraft } from '../types'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { createAccount, syncClockOffset } from '../lib/adminApi'
import { APP_CONFIG, DEFAULT_ADMIN } from '../lib/config'
import {
  Badge,
  CopyButton,
  Field,
  Input,
  Logo,
  SecretInput,
  Spinner,
  Switch,
} from '../components/Common'
import { ServiceStatus } from '../components/ServiceStatus'

type Tab = 'signin' | 'create'

export function LoginPage() {
  const navigate = useNavigate()
  const { session, signIn } = useAuth()
  const toast = useToast()

  const [tab, setTab] = useState<Tab>('signin')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [accessKey, setAccessKey] = useState('')
  const [secretKey, setSecretKey] = useState('')
  const [remember, setRemember] = useState(true)

  const [operatorKey, setOperatorKey] = useState<string>(DEFAULT_ADMIN.accessKey)
  const [operatorSecret, setOperatorSecret] = useState<string>(DEFAULT_ADMIN.secretKey)
  const [newKey, setNewKey] = useState('')
  const [pattern, setPattern] = useState('*')
  const [permissions, setPermissions] = useState<string[]>(['read', 'write', 'delete'])
  const [grantAdmin, setGrantAdmin] = useState(false)
  const [created, setCreated] = useState<{ accessKey: string; secretKey: string; warnings: string[] } | null>(null)

  useEffect(() => {
    if (session) navigate('/app/overview', { replace: true })
  }, [session, navigate])

  const permissionOptions = useMemo(
    () => [
      { id: 'read', label: 'Read', hint: 'GET + HEAD' },
      { id: 'write', label: 'Write', hint: 'PUT + POST' },
      { id: 'delete', label: 'Delete', hint: 'DELETE' },
    ],
    [],
  )

  const togglePermission = (permission: string) => {
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission],
    )
  }

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const result = await signIn({ accessKey, secretKey, remember })
      if (result.warning) toast.warning('Signed in with a note', result.warning)
      else toast.success('Welcome back', `Signed in as ${accessKey.trim()}`)
      navigate('/app/overview', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign in failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!newKey.trim()) {
      setError('Choose an access key for the new account.')
      return
    }
    if (!permissions.length) {
      setError('Choose at least one permission, or grant admin access.')
      return
    }
    setBusy(true)
    setCreated(null)
    try {
      const offset = await syncClockOffset(operatorKey.trim())
      const draft: AccountDraft = {
        accessKey: newKey.trim(),
        pattern: pattern.trim() || '*',
        permissions: [
          ...permissions,
          ...(grantAdmin && pattern.trim() === '*' ? ['admin'] : []),
        ],
      }
      const result = await createAccount(
        { accessKey: operatorKey.trim(), secretKey: operatorSecret.trim() },
        draft,
        offset,
      )
      setCreated(result)
      if (result.warnings.length) {
        result.warnings.forEach((warning) => toast.warning('Account created with a warning', warning))
      }
      await signIn({
        accessKey: result.accessKey,
        secretKey: result.secretKey,
        remember: true,
      })
      toast.success('Account created', `Signed in as ${result.accessKey}`)
      navigate('/app/overview', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Account creation failed.')
      setBusy(false)
    }
  }

  const retryCreatedSignIn = async () => {
    if (!created) return
    setBusy(true)
    setError(null)
    try {
      await signIn({ accessKey: created.accessKey, secretKey: created.secretKey, remember: true })
      navigate('/app/overview', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign in failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-aurora" aria-hidden="true">
        <span className="login-orb login-orb-a" />
        <span className="login-orb login-orb-b" />
        <span className="login-orb login-orb-c" />
        <span className="login-grid" />
      </div>

      <main className="login-shell">
        <section className="login-story">
          <div className="login-story-top">
            <Logo size="lg" />
            <Badge tone="success" dot>
              self-hosted · S3 compatible
            </Badge>
          </div>

          <div className="login-headline">
            <span className="eyebrow">
              <Sparkles size={14} />
              The Object3 control room
            </span>
            <h1>
              Your objects,
              <br />
              <span className="text-gradient">beautifully in orbit.</span>
            </h1>
            <p>
              A polished front-end for your own object storage. Sign every request with AWS
              Signature V4, upload huge files in resumable parts, and manage the whole
              control plane — without touching a terminal.
            </p>
          </div>

          <ul className="feature-list">
            <li>
              <span className="feature-icon">
                <ShieldCheck size={17} />
              </span>
              <div>
                <strong>Browser-side SigV4</strong>
                <span>Every byte is signed natively with WebCrypto — your keys never leave this tab.</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <Layers size={17} />
              </span>
              <div>
                <strong>Multipart, resumable uploads</strong>
                <span>Large objects are chunked, tracked and merged by the storage engine.</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <Gauge size={17} />
              </span>
              <div>
                <strong>Versions & range downloads</strong>
                <span>Keep every write, preview files, and fetch any version on demand.</span>
              </div>
            </li>
          </ul>

          <div className="orbit-stage" aria-hidden="true">
            <span className="orbit-ring orbit-ring-1" />
            <span className="orbit-ring orbit-ring-2" />
            <span className="orbit-core">
              <CloudUpload size={26} />
            </span>
            <span className="orbit-chip orbit-chip-1">S3</span>
            <span className="orbit-chip orbit-chip-2">SigV4</span>
            <span className="orbit-chip orbit-chip-3">multipart</span>
            <span className="orbit-chip orbit-chip-4">versions</span>
          </div>

          <div className="login-services">
            <ServiceStatus detailed />
            <span className="login-services-note">
              {APP_CONFIG.s3Endpoint} · {APP_CONFIG.adminEndpoint}
            </span>
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-card">
            <div className="auth-tabs" role="tablist" aria-label="Authentication">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                className={tab === 'signin' ? 'is-active' : ''}
                onClick={() => {
                  setTab('signin')
                  setError(null)
                }}
              >
                <LockKeyhole size={15} />
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'create'}
                className={tab === 'create' ? 'is-active' : ''}
                onClick={() => {
                  setTab('create')
                  setError(null)
                }}
              >
                <UserPlus size={15} />
                Create account
              </button>
            </div>

            {error ? (
              <div className="alert alert-danger" role="alert">
                <Triangle size={17} />
                <div>
                  <strong>That didn&apos;t work</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            {created && tab === 'create' ? (
              <div className="created-panel">
                <div className="created-head">
                  <span className="created-check">
                    <Check size={16} />
                  </span>
                  <div>
                    <strong>Account created</strong>
                    <p>The secret is shown once here — you are already signed in.</p>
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
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void retryCreatedSignIn()}
                  disabled={busy}
                >
                  {busy ? <Spinner /> : <ArrowRight size={16} />}
                  Open my workspace
                </button>
              </div>
            ) : tab === 'signin' ? (
              <form className="auth-form" onSubmit={handleSignIn}>
                <div className="auth-heading">
                  <h2>Welcome back</h2>
                  <p>Use the access key and secret key issued by your control plane.</p>
                </div>

                <Field label="Access key" htmlFor="login-access-key">
                  <Input
                    id="login-access-key"
                    icon={<UserRound size={16} />}
                    value={accessKey}
                    onChange={(event) => setAccessKey(event.target.value)}
                    placeholder="e.g. dev-user"
                    autoComplete="username"
                    spellCheck={false}
                  />
                </Field>

                <Field label="Secret key" htmlFor="login-secret-key">
                  <SecretInput
                    id="login-secret-key"
                    icon={<FingerprintPattern size={16} />}
                    value={secretKey}
                    onChange={setSecretKey}
                    placeholder="Your secret key"
                    autoComplete="current-password"
                  />
                </Field>

                <div className="auth-row">
                  <Switch checked={remember} onChange={setRemember} label="Remember this device" />
                  <span className="auth-row-note">stored in this browser</span>
                </div>

                <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
                  {busy ? <Spinner /> : <ArrowRight size={17} />}
                  {busy ? 'Verifying signature…' : 'Enter workspace'}
                </button>

                <div className="quick-fill">
                  <span>Default operator</span>
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccessKey(DEFAULT_ADMIN.accessKey)
                        setSecretKey(DEFAULT_ADMIN.secretKey)
                      }}
                    >
                      admin / admin-secret
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <form className="auth-form" onSubmit={handleCreate}>
                <div className="auth-heading">
                  <h2>Create a storage account</h2>
                  <p>
                    Accounts are provisioned through AdminAPI, so an operator key with
                    <code> admin </code>
                    permission is required.
                  </p>
                </div>

                <fieldset className="form-section">
                  <legend>
                    <KeyRound size={14} /> Operator credentials
                  </legend>
                  <div className="field-grid">
                    <Field label="Operator access key">
                      <Input
                        icon={<UserRound size={16} />}
                        value={operatorKey}
                        onChange={(event) => setOperatorKey(event.target.value)}
                        placeholder="admin"
                        spellCheck={false}
                      />
                    </Field>
                    <Field label="Operator secret">
                      <SecretInput
                        value={operatorSecret}
                        onChange={setOperatorSecret}
                        placeholder="admin-secret"
                        icon={<FingerprintPattern size={16} />}
                      />
                    </Field>
                  </div>
                  <p className="form-note">
                    Need a different operator? Clear these fields and paste the admin key pair
                    from your control plane.
                  </p>
                </fieldset>

                <fieldset className="form-section">
                  <legend>
                    <UserPlus size={14} /> New account
                  </legend>
                  <div className="field-grid">
                    <Field
                      label="Access key"
                      hint="This becomes the user's identity, e.g. sara or acme-team."
                    >
                      <Input
                        icon={<UserRound size={16} />}
                        value={newKey}
                        onChange={(event) => setNewKey(event.target.value)}
                        placeholder="e.g. sara"
                        spellCheck={false}
                      />
                    </Field>
                    <Field
                      label="Authorization pattern"
                      hint="Use * for everything, or a bucket scope such as photos/*."
                    >
                      <Input
                        icon={<Layers size={16} />}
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
                      {permissionOptions.map((option) => {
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
                </fieldset>

                <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
                  {busy ? <Spinner /> : <UserPlus size={17} />}
                  {busy ? 'Provisioning account…' : 'Create account & sign in'}
                </button>

                <p className="auth-fineprint">
                  The new secret key is generated by AdminAPI and shown after creation. Object3
                  Studio keeps it in this browser only.
                </p>
              </form>
            )}

            <div className="auth-footer">
              <ShieldCheck size={14} />
              <span>Requests are signed locally and proxied to your services. No cloud round-trips.</span>
            </div>
          </div>

          <p className="login-footnote">
            Object3 Studio · a local-first front-end · <span>built for Object3</span>
          </p>
        </section>
      </main>
    </div>
  )
}
