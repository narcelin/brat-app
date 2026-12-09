/** Shown the moment a tab or link is tapped, while the server renders the
 *  next screen. Without it the old page just sat there until the new one was
 *  ready, which read as the tap not registering. */
export default function Loading() {
  return (
    <main className="screen" aria-busy="true">
      <div className="page-loading" role="status">
        <span className="page-loading-dot" />
        <span className="sr-only">Loading…</span>
      </div>
    </main>
  )
}
