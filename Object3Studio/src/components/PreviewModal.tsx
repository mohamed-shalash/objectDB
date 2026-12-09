import { useEffect, useState } from 'react'
import { Download, FileQuestionMark, Loader, Triangle } from 'lucide-react'
import type { ObjectRef } from '../types'
import { useAuth } from '../context/AuthContext'
import { downloadObject } from '../lib/sigv4'
import { canPreview, fileKind } from '../lib/files'
import { Modal } from './Modal'
import { Spinner } from './Common'

interface PreviewState {
  loading: boolean
  error?: string
  url?: string
  text?: string
}

export function PreviewModal({
  open,
  objectRef,
  title,
  onClose,
  onDownload,
}: {
  open: boolean
  objectRef: ObjectRef | null
  title: string
  onClose: () => void
  onDownload: (ref: ObjectRef) => void
}) {
  const { session, clockOffset } = useAuth()
  const [state, setState] = useState<PreviewState>({ loading: false })

  const bucket = objectRef?.bucket
  const key = objectRef?.key
  const versionId = objectRef?.versionId

  useEffect(() => {
    if (!open || !session || !bucket || !key) return undefined
    let active = true
    let objectUrl: string | undefined
    setState({ loading: true })

    const run = async () => {
      try {
        const blob = await downloadObject(
          { accessKey: session.accessKey, secretKey: session.secretKey },
          { bucket, key, versionId },
          clockOffset,
        )
        if (!active) return
        const kind = fileKind(key, blob.type)
        if (['text', 'code'].includes(kind) && blob.size <= 1024 * 1024) {
          const text = await blob.text()
          if (active) setState({ loading: false, text })
          return
        }
        if (canPreview(kind, blob.size) && ['image', 'video', 'audio', 'pdf'].includes(kind)) {
          objectUrl = URL.createObjectURL(blob)
          if (active) setState({ loading: false, url: objectUrl })
          return
        }
        setState({ loading: false, error: 'This file type cannot be previewed in the browser.' })
      } catch (error) {
        if (active) {
          setState({
            loading: false,
            error: error instanceof Error ? error.message : 'The preview could not be loaded.',
          })
        }
      }
    }

    void run()
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [open, session, bucket, key, versionId, clockOffset])

  const kind = key ? fileKind(key) : 'other'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={objectRef ? `s3://${objectRef.bucket}/${objectRef.key}` : undefined}
      size="xl"
      className="preview-modal"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          {objectRef ? (
            <button type="button" className="btn btn-primary" onClick={() => onDownload(objectRef)}>
              <Download size={15} />
              Download
            </button>
          ) : null}
        </>
      }
    >
      <div className={`preview-surface preview-${kind}`}>
        {state.loading ? (
          <div className="preview-placeholder">
            <Loader size={28} className="spin" />
            <strong>Fetching signed object…</strong>
            <span>Your browser is assembling the SigV4 request.</span>
          </div>
        ) : state.error ? (
          <div className="preview-placeholder">
            {state.error.includes('cannot') ? (
              <FileQuestionMark size={30} />
            ) : (
              <Triangle size={30} className="text-danger" />
            )}
            <strong>Preview unavailable</strong>
            <span>{state.error}</span>
            {objectRef ? (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => onDownload(objectRef)}>
                <Download size={14} />
                Download instead
              </button>
            ) : null}
          </div>
        ) : state.text !== undefined ? (
          <pre className="preview-text">{state.text || '(empty file)'}</pre>
        ) : state.url ? (
          kind === 'image' ? (
            <img src={state.url} alt={title} className="preview-image" />
          ) : kind === 'video' ? (
            <video src={state.url} controls autoPlay className="preview-video" />
          ) : kind === 'audio' ? (
            <div className="preview-audio">
              <span className={`audio-wave audio-wave-${kind}`}>
                {Array.from({ length: 26 }).map((_, index) => (
                  <i key={index} style={{ height: `${18 + ((index * 17) % 52)}%` }} />
                ))}
              </span>
              <audio src={state.url} controls autoPlay />
            </div>
          ) : (
            <iframe src={state.url} title={title} className="preview-frame" />
          )
        ) : (
          <div className="preview-placeholder">
            <Spinner size={24} />
          </div>
        )}
      </div>
    </Modal>
  )
}
