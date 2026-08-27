import { useCallback, useEffect, useState } from 'react'

/**
 * What is being looked at, held in the URL.
 *
 * A bench reload keeps the view, and a link to a specific well can be pasted
 * into a lab notebook. The well is identified by id rather than label because
 * that is what the API accepts, so a pasted link can fetch history immediately
 * instead of waiting for the plate to resolve.
 *
 * The slow-growth focus lives here too rather than in component state, for the
 * same reason: "these are the wells that have stalled" is a thing worth
 * sending someone, and the app has no client store by design.
 *
 * Deliberately not react-router: three query parameters do not need one.
 */

export interface Selection {
  plateId: number | null
  wellId: number | null
  focusSlow: boolean
}

function readSelection(): Selection {
  const params = new URLSearchParams(window.location.search)
  return {
    plateId: parseId(params.get('plate')),
    wellId: parseId(params.get('well')),
    focusSlow: params.get('slow') === '1',
  }
}

function parseId(raw: string | null): number | null {
  if (raw === null) return null
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

export function useSelection() {
  const [selection, setSelection] = useState<Selection>(readSelection)

  useEffect(() => {
    const syncFromUrl = () => setSelection(readSelection())
    window.addEventListener('popstate', syncFromUrl)
    return () => window.removeEventListener('popstate', syncFromUrl)
  }, [])

  const select = useCallback((change: Partial<Selection>) => {
    const next = { ...readSelection(), ...change }

    const params = new URLSearchParams()
    if (next.plateId !== null) params.set('plate', String(next.plateId))
    if (next.wellId !== null) params.set('well', String(next.wellId))
    // Only written when on, so the ordinary URL stays as short as it was.
    if (next.focusSlow) params.set('slow', '1')

    const query = params.toString()
    window.history.pushState(null, '', query ? `?${query}` : window.location.pathname)
    setSelection(next)
  }, [])

  return { ...selection, select }
}
