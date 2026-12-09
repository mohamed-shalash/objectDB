import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Server } from 'lucide-react'
import { checkAdminHealth } from '../lib/adminApi'
import { checkS3Health } from '../lib/sigv4'
import { APP_CONFIG } from '../lib/config'
import { Spinner } from './Common'

export interface ServiceHealthState {
  s3: { online: boolean; latency: number } | null
  admin: { online: boolean; latency: number } | null
  checking: boolean
  lastChecked: number | null
}

export function useServiceHealth() {
  const [state, setState] = useState<ServiceHealthState>({
    s3: null,
    admin: null,
    checking: true,
    lastChecked: null,
  })

  const refresh = useCallback(async () => {
    setState((current) => ({ ...current, checking: true }))
    const [s3, admin] = await Promise.all([checkS3Health(), checkAdminHealth()])
    setState({ s3, admin, checking: false, lastChecked: Date.now() })
  }, [])

  useEffect(() => {
    void refresh()
    const interval = window.setInterval(() => void refresh(), 45_000)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh])

  return { ...state, refresh }
}

export function ServiceStatus({ detailed = false }: { detailed?: boolean }) {
  const { s3, admin, checking, refresh } = useServiceHealth()

  return (
    <div className={`service-status ${detailed ? 'service-status-detailed' : ''}`}>
      <ServicePill
        label="ObjectStoreDB"
        endpoint={detailed ? APP_CONFIG.s3Endpoint : undefined}
        state={s3}
        checking={checking}
      />
      <ServicePill
        label="AdminAPI"
        endpoint={detailed ? APP_CONFIG.adminEndpoint : undefined}
        state={admin}
        checking={checking}
      />
      <button type="button" className="icon-btn icon-btn-sm" onClick={() => void refresh()} title="Check services">
        {checking ? <Spinner size={14} /> : <RefreshCw size={14} />}
      </button>
    </div>
  )
}

function ServicePill({
  label,
  endpoint,
  state,
  checking,
}: {
  label: string
  endpoint?: string
  state: { online: boolean; latency: number } | null
  checking: boolean
}) {
  const online = state?.online ?? false
  const statusClass = state ? (online ? 'is-online' : 'is-offline') : 'is-unknown'
  return (
    <span className={`status-pill ${statusClass}`} title={state ? `${online ? 'Online' : 'Offline'} · ${state.latency}ms` : 'Checking'}>
      <span className="status-dot" />
      <span className="status-copy">
        <strong>{label}</strong>
        {endpoint ? <small>{endpoint}</small> : null}
      </span>
      {checking && !state ? <Server size={13} className="status-server" /> : null}
    </span>
  )
}
