'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CaptureSheet } from './CaptureSheet'
import { SubmitFlow } from './SubmitFlow'

/** Gates the camera behind a deliberate tap. Opening `getUserMedia` on page
 *  load threw the viewer straight into a camera — and triggered a permission
 *  prompt — before they had even read what the objective was. */
export function SubmitPanel({
  objectiveId,
  playerId,
  alreadySubmitted,
}: {
  objectiveId: number
  playerId: string
  alreadySubmitted: boolean
}) {
  const router = useRouter()
  const [capturing, setCapturing] = useState(false)
  // Two taps, not a browser confirm(): a native dialog blocks the page and
  // reads as an error on a phone.
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function deleteProof() {
    setDeleting(true)
    setError(null)
    const res = await fetch('/api/submissions', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ objectiveId }),
    }).catch(() => null)
    const body = await res?.json().catch(() => null)
    setDeleting(false)
    setConfirmingDelete(false)
    if (!res?.ok) {
      setError(body?.error ?? 'Could not delete your proof.')
      return
    }
    router.refresh()
  }

  if (capturing) {
    return (
      <CaptureSheet onClose={() => setCapturing(false)}>
        <SubmitFlow
          objectiveId={objectiveId}
          playerId={playerId}
          onClose={() => setCapturing(false)}
          alreadySubmitted={alreadySubmitted}
        />
      </CaptureSheet>
    )
  }

  return (
    <div className="stack">
      {alreadySubmitted && (
        <p className="status">You have posted for this one. Recording again replaces it.</p>
      )}
      <button className="btn" disabled={deleting} onClick={() => setCapturing(true)}>
        {alreadySubmitted ? 'Replace my proof' : 'Record proof'}
      </button>
      {alreadySubmitted &&
        (confirmingDelete ? (
          <div className="stack">
            <p className="status">Delete your proof? You will have nothing posted for this one.</p>
            <button className="btn danger" disabled={deleting} onClick={deleteProof}>
              {deleting ? 'Deleting…' : 'Yes, delete it'}
            </button>
            <button
              className="btn ghost"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
            >
              Keep it
            </button>
          </div>
        ) : (
          <button className="btn ghost" onClick={() => setConfirmingDelete(true)}>
            Delete my proof
          </button>
        ))}
      {error && <p className="status admin-error">{error}</p>}
    </div>
  )
}
