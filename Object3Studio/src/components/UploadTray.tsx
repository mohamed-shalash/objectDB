import { useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, Clock3, CircleX, X } from 'lucide-react'
import { useTransfers } from '../context/TransferContext'
import { formatBytes, percent } from '../lib/format'
import { fileKind } from '../lib/files'
import { ObjectGlyph, Spinner } from './Common'

export function UploadTray() {
  const { tasks, dismiss, clearFinished } = useTransfers()
  const [collapsed, setCollapsed] = useState(false)

  if (!tasks.length) return null

  const active = tasks.filter((task) => task.status === 'queued' || task.status === 'running').length
  const finished = tasks.length - active

  return (
    <div className={`transfer-tray ${collapsed ? 'is-collapsed' : ''}`}>
      <header className="transfer-head">
        <div className="transfer-title">
          <span className={`transfer-pulse ${active ? 'is-active' : ''}`} />
          <div>
            <strong>{active ? `Uploading ${active} ${active === 1 ? 'file' : 'files'}` : 'Transfers'}</strong>
            <span>
              {active
                ? 'Signed multipart pipeline'
                : `${finished} finished ${finished === 1 ? 'transfer' : 'transfers'}`}
            </span>
          </div>
        </div>
        <div className="transfer-head-actions">
          {finished > 0 && !collapsed ? (
            <button type="button" className="text-btn" onClick={clearFinished}>
              Clear
            </button>
          ) : null}
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => setCollapsed((current) => !current)}
            aria-label={collapsed ? 'Expand transfers' : 'Collapse transfers'}
          >
            {collapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </header>

      {!collapsed ? (
        <div className="transfer-list">
          {tasks
            .slice()
            .reverse()
            .map((task) => {
              const progress =
                task.status === 'done' ? 100 : percent(task.loaded, task.size || 1)
              return (
                <div key={task.id} className={`transfer-row is-${task.status}`}>
                  <ObjectGlyph kind={fileKind(task.key)} size={18} />
                  <div className="transfer-info">
                    <div className="transfer-name">
                      <strong title={task.fileName}>{task.fileName}</strong>
                      <span>{task.size ? formatBytes(task.size) : '0 B'}</span>
                    </div>
                    <div className="transfer-meta">
                      <span title={`${task.bucket}/${task.key}`}>
                        {task.bucket}/{task.key}
                      </span>
                      {task.mode === 'multipart' ? <em>multipart</em> : null}
                    </div>
                    <div className="transfer-bar">
                      <span
                        className="transfer-bar-fill"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    {task.status === 'error' ? (
                      <p className="transfer-error" title={task.error}>
                        {task.error}
                      </p>
                    ) : (
                      <div className="transfer-progress-line">
                        <span>{progress}%</span>
                        <span>
                          {task.status === 'queued'
                            ? 'Queued'
                            : task.status === 'running'
                              ? `${formatBytes(task.loaded)} of ${formatBytes(task.size)}`
                              : 'Complete'}
                        </span>
                      </div>
                    )}
                  </div>
                  <span className="transfer-status">
                    {task.status === 'done' ? (
                      <CheckCircle2 size={17} className="text-success" />
                    ) : task.status === 'error' ? (
                      <button type="button" className="icon-btn icon-btn-sm" onClick={() => dismiss(task.id)} aria-label="Dismiss failed transfer">
                        <CircleX size={17} className="text-danger" />
                      </button>
                    ) : task.status === 'running' ? (
                      <Spinner size={16} />
                    ) : (
                      <Clock3 size={16} className="text-muted" />
                    )}
                  </span>
                  {task.status === 'done' ? (
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm transfer-dismiss"
                      onClick={() => dismiss(task.id)}
                      aria-label="Dismiss transfer"
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
              )
            })}
        </div>
      ) : null}
    </div>
  )
}
