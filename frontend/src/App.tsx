import { useEffect, useState } from 'react'

// Phase 0 placeholder. Its only job is to prove the Vite dev proxy reaches
// Django on the same origin; Phase 5 replaces this with the plate view.
type ApiStatus =
  { state: 'loading' } | { state: 'ok'; status: string } | { state: 'error'; message: string }

export default function App() {
  const [api, setApi] = useState<ApiStatus>({ state: 'loading' })

  useEffect(() => {
    let cancelled = false

    fetch('/api/health')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<{ status: string }>
      })
      .then((body) => {
        if (!cancelled) setApi({ state: 'ok', status: body.status })
      })
      .catch((error: unknown) => {
        if (!cancelled) setApi({ state: 'error', message: String(error) })
      })

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main>
      <h1>Confluency Tracker</h1>
      <p>
        Backend: {api.state === 'loading' && <span>checking…</span>}
        {api.state === 'ok' && <strong>reachable ({api.status})</strong>}
        {api.state === 'error' && <strong>unreachable — {api.message}</strong>}
      </p>
    </main>
  )
}
