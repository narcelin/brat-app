'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Capture } from './Capture'
import { Trimmer } from './Trimmer'
import { chooseSaveStrategy } from '../lib/media/save'
import { MAX_UPLOAD_BYTES, validateTrim } from '../lib/domain/trim'
import { holdReload } from '../lib/pwa/reload-guard'
import { supabaseBrowser } from '../lib/supabase/browser'
import { MEDIA_BUCKET } from '../lib/supabase/bucket'

/** Extension for the storage key. Only cosmetic — the server picks the key
 *  and strips anything that is not alphanumeric. */
function extensionFor(file: File): string {
  const fromName = file.name.includes('.') ? file.name.split('.').pop() : ''
  if (fromName) return fromName
  if (file.type.startsWith('image/')) return 'jpg'
  return file.type.includes('mp4') ? 'mp4' : 'webm'
}

export function SubmitFlow({
  objectiveId,
  playerId,
  onClose,
  alreadySubmitted,
}: {
  objectiveId: number
  /** The viewer's own id, used to derive their upload key. Never another
   *  player's — nothing about anyone else reaches this component. */
  playerId: string
  onClose: () => void
  /** Whether the player already has proof posted for this objective. Only
   *  affects wording: discarding a take must make clear whether it leaves an
   *  existing submission standing or leaves them with nothing posted. */
  alreadySubmitted: boolean
}) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<'photo' | 'video'>('video')
  const [duration, setDuration] = useState(0)
  const [trim, setTrim] = useState({ start: 0, end: 0, valid: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Memoised on `file` so a re-render (e.g. every Trimmer.onChange tick while
  // dragging the trim slider) does not mint a fresh blob URL each time — and
  // revoked below whenever `file` changes or the component unmounts, so URLs
  // never outlive the file they point to.
  // The container's duration is authoritative over the wall-clock estimate
  // taken while recording; submitting the estimate can put trim_end past the
  // real end, which the server rejects.
  const handleMeasuredDuration = useCallback((seconds: number) => setDuration(seconds), [])

  // Stable identity so the Trimmer's reporting effect has nothing to react to.
  const handleTrimChange = useCallback(
    (start: number, end: number, valid: boolean) => setTrim({ start, end, valid }),
    [],
  )

  // Held for the whole life of the capture sheet. A service-worker update
  // reloads the page to shed stale code, and doing that mid-recording — or
  // while a finished take sits unuploaded on the review screen — would throw
  // the recording away with nothing to recover it from.
  useEffect(() => holdReload(), [])

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  async function submit() {
    if (!file) return
    setError(null)

    // Fail fast and legibly rather than letting the store reject the PUT.
    // The same cap is enforced server-side, in the token and again against
    // the stored blob's real size.
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('That recording is too large to upload. Try a shorter clip.')
      return
    }

    setBusy(true)

    const trimFields =
      kind === 'video'
        ? { trimStart: trim.start, trimEnd: trim.end, duration }
        : {}

    try {
      // Straight to Storage: routing the file through a serverless function
      // would cap it at ~4.5MB, which a ~25s clip already exceeds. The upload
      // route re-checks every rule before signing a URL, and picks the key.
      const signRes = await fetch('/api/submissions/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          objectiveId,
          kind,
          contentType: file.type,
          sizeBytes: file.size,
          extension: extensionFor(file),
          ...trimFields,
        }),
      })
      const signed = await signRes.json().catch(() => null)
      if (!signRes.ok || !signed?.path || !signed?.token) {
        setError(signed?.error ?? 'Upload failed')
        return
      }

      const { error: uploadError } = await supabaseBrowser()
        .storage.from(MEDIA_BUCKET)
        .uploadToSignedUrl(signed.path, signed.token, file, {
          // Without codec parameters: the bucket's MIME allow-list matches
          // 'video/*', and 'video/webm;codecs=vp9' is not a plain type.
          contentType: file.type.split(';')[0],
        })
      if (uploadError) {
        setError('Upload failed. Check your connection and try again.')
        return
      }

      // Then a tiny JSON body to record the row.
      const res = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          pathname: signed.path,
          objectiveId,
          kind,
          ...trimFields,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: 'Upload failed' }))
        setError(body.error ?? 'Upload failed')
        return
      }

      // Stay on this challenge: close the camera sheet and re-render the page
      // so the new proof shows in place. Sending the player home after a
      // replace made them dig back in to check what they had just posted.
      router.refresh()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  if (!file) {
    return (
      <Capture
        onCancel={onClose}
        onCaptured={(captured, capturedKind, capturedDuration) => {
          setFile(captured)
          setKind(capturedKind)
          setDuration(capturedDuration)
          const end = Math.min(15, capturedDuration)
          setTrim({ start: 0, end, valid: validateTrim(0, end, capturedDuration).ok })
        }}
      />
    )
  }

  /** iOS Safari ignores the `download` attribute on a blob: URL and navigates
   *  to it instead, replacing the app — and going back then lands on a revoked
   *  URL. The share sheet is both the fix and the more native way to save to
   *  Photos.
   *
   *  The fallback opens in a NEW context deliberately: on any browser that
   *  ignores `download` for blob: URLs, a same-tab anchor click would
   *  reproduce the original bug. */
  async function saveRecording() {
    if (!file || !previewUrl) return

    if (chooseSaveStrategy(navigator, file) === 'share') {
      try {
        await navigator.share({ files: [file] })
        return
      } catch (err) {
        // Dismissing the share sheet is not a failure worth reporting.
        if (err instanceof Error && err.name === 'AbortError') return
        // Anything else falls through to the download path below.
      }
    }

    const link = document.createElement('a')
    link.href = previewUrl
    link.download = file.name
    link.target = '_blank'
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return (
    <div className="sheet-body sheet-review">
      <div className="sheet-review-media">
      {kind === 'video' && previewUrl ? (
        <Trimmer
          src={previewUrl}
          duration={duration}
          onChange={handleTrimChange}
          onDuration={handleMeasuredDuration}
        />
      ) : (
        previewUrl && <img src={previewUrl} alt="Your proof" className="preview" />
      )}
      </div>

      <p className="status">
        {alreadySubmitted
          ? 'Submitting replaces the proof you already posted.'
          : 'Nothing is posted until you submit.'}
      </p>

      {error && <p className="status">{error}</p>}

      <button
        className="sheet-close"
        onClick={onClose}
        disabled={busy}
        aria-label={alreadySubmitted ? 'Discard this take and keep your current proof' : 'Discard this take'}
      >
        ✕
      </button>

      <div className="sheet-review-actions">
        <button
          className="btn"
          disabled={busy || (kind === 'video' && !trim.valid)}
          onClick={submit}
        >
          {busy ? 'Uploading…' : 'Submit proof'}
        </button>
        <button className="btn ghost" onClick={() => setFile(null)} disabled={busy}>
          Retake
        </button>
        {/* Nothing has been uploaded yet at this point — the upload only
            happens on submit — so leaving simply drops the local file. */}
        <button className="btn ghost" onClick={onClose} disabled={busy}>
          {alreadySubmitted ? 'Discard — keep my current proof' : 'Discard and close'}
        </button>
        {previewUrl && (
          <button className="btn ghost" onClick={saveRecording} disabled={busy}>
            Save full recording to my phone
          </button>
        )}
      </div>
    </div>
  )
}
