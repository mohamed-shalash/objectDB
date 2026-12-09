import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Credentials, Session, UserProfile } from '../types'
import {
  checkS3Health,
  probeS3Credentials,
} from '../lib/sigv4'
import {
  flattenProfile,
  getUser,
  isAdminProfile,
  syncClockOffset,
} from '../lib/adminApi'
import {
  clearOperator,
  clearSession,
  loadKnownUsers,
  loadOperator,
  loadSession,
  rememberKnownUser,
  saveOperator,
  saveSession,
  type OperatorCredentials,
} from '../lib/storage'

export interface SignInInput {
  accessKey: string
  secretKey: string
  remember: boolean
}

interface AuthContextValue {
  session: Session | null
  operator: OperatorCredentials | null
  clockOffset: number
  signIn: (input: SignInInput) => Promise<{ warning?: string }>
  signOut: () => void
  unlockOperator: (credentials: OperatorCredentials) => Promise<UserProfile>
  lockOperator: () => void
  updateSecret: (secretKey: string) => void
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function profileSummary(profile: UserProfile | null) {
  if (!profile) return { permissions: [] as string[], patterns: [] as string[] }
  return flattenProfile(profile)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession())
  const [operator, setOperator] = useState<OperatorCredentials | null>(() => loadOperator())
  const [clockOffset, setClockOffset] = useState<number>(() => loadSession()?.clockOffset ?? 0)

  const signIn = useCallback(async (input: SignInInput) => {
    const accessKey = input.accessKey.trim()
    const secretKey = input.secretKey.trim()
    if (!accessKey) throw new Error('Enter your access key.')
    if (!secretKey) throw new Error('Enter your secret key.')

    const health = await checkS3Health()
    if (!health.online) {
      throw new Error(
        'ObjectStoreDB is offline. Start the storage service on http://localhost:8080, then try again.',
      )
    }

    const offset = await syncClockOffset(accessKey)
    const credentials: Credentials = { accessKey, secretKey }
    const probe = await probeS3Credentials(credentials, offset)
    if (!probe.valid) {
      throw new Error(probe.detail ?? 'The access key or secret key is not valid.')
    }

    let profile: UserProfile | null = null
    try {
      profile = await getUser(credentials, accessKey, offset)
    } catch {
      profile = null
    }

    const known = loadKnownUsers().find((item) => item.accessKey === accessKey)
    const summary = profileSummary(profile)
    const permissions = summary.permissions.length
      ? summary.permissions
      : known?.permissions ?? []
    const patterns = summary.patterns.length
      ? summary.patterns
      : known?.pattern
        ? [known.pattern]
        : []
    const admin = profile ? isAdminProfile(profile) : false

    const nextSession: Session = {
      accessKey,
      secretKey,
      remember: input.remember,
      isAdmin: admin,
      profile,
      signedInAt: Date.now(),
      clockOffset: offset,
      permissions,
      patterns,
    }

    saveSession(nextSession)
    setSession(nextSession)
    setClockOffset(offset)

    if (admin) {
      const operatorCredentials = { accessKey, secretKey }
      saveOperator(operatorCredentials)
      setOperator(operatorCredentials)
    }

    rememberKnownUser({
      accessKey,
      pattern: patterns[0],
      permissions,
      createdAt: known?.createdAt ?? Date.now(),
      note: profile ? 'synced from AdminAPI' : known?.note ?? 'signed in through Object3 Studio',
    })

    return { warning: probe.warning }
  }, [])

  const signOut = useCallback(() => {
    clearSession()
    clearOperator()
    setSession(null)
    setOperator(null)
    setClockOffset(0)
  }, [])

  const unlockOperator = useCallback(
    async (credentials: OperatorCredentials) => {
      const accessKey = credentials.accessKey.trim()
      const secretKey = credentials.secretKey.trim()
      if (!accessKey || !secretKey) {
        throw new Error('Enter the operator access key and secret key.')
      }
      const cleaned: OperatorCredentials = { accessKey, secretKey }
      const profile = await getUser(cleaned, accessKey, clockOffset)
      if (!isAdminProfile(profile)) {
        throw new Error('This account does not have the admin permission on the control plane.')
      }
      saveOperator(cleaned)
      setOperator(cleaned)
      return profile
    },
    [clockOffset],
  )

  const lockOperator = useCallback(() => {
    clearOperator()
    setOperator(null)
  }, [])

  const updateSecret = useCallback(
    (secretKey: string) => {
      const sessionKey = session?.accessKey
      setSession((current) => {
        if (!current) return current
        const next = { ...current, secretKey }
        saveSession(next)
        return next
      })
      setOperator((current) => {
        // Only mirror the new secret when the operator is the same account.
        // Unlocking admin while signed in as another user must stay intact.
        if (!current || current.accessKey !== sessionKey) return current
        const next = { ...current, secretKey }
        saveOperator(next)
        return next
      })
    },
    [session],
  )

  const refreshProfile = useCallback(async () => {
    if (!session) return
    try {
      const profile = await getUser(
        { accessKey: session.accessKey, secretKey: session.secretKey },
        session.accessKey,
        clockOffset,
      )
      const summary = flattenProfile(profile)
      const admin = isAdminProfile(profile)
      const next: Session = {
        ...session,
        profile,
        isAdmin: admin,
        permissions: summary.permissions,
        patterns: summary.patterns,
        clockOffset,
      }
      saveSession(next)
      setSession(next)
      rememberKnownUser({
        accessKey: session.accessKey,
        pattern: summary.patterns[0],
        permissions: summary.permissions,
        createdAt: Date.now(),
        note: 'synced from AdminAPI',
      })
    } catch (error) {
      throw error instanceof Error ? error : new Error('Could not refresh the profile.')
    }
  }, [session, clockOffset])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      operator,
      clockOffset,
      signIn,
      signOut,
      unlockOperator,
      lockOperator,
      updateSecret,
      refreshProfile,
    }),
    [
      session,
      operator,
      clockOffset,
      signIn,
      signOut,
      unlockOperator,
      lockOperator,
      updateSecret,
      refreshProfile,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
