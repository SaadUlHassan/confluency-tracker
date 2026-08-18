import { useCallback, useEffect, useState } from 'react'

/**
 * Which plate and well are selected, held in the URL.
 *
 * A bench reload keeps the view, and a link to a specific well can be pasted
 * into a lab notebook. The well is identified by id rather than label because
 * that is what the API accepts, so a pasted link can fetch history immediately
 * instead of waiting for the plate to resolve.
 *
 * Deliberately not react-router: two query parameters do not need one.
 */

export interface Selection {
  plateId: number | null
  wellId: number | null
}

function readSelection(): Selection {
  const params = new URLSearchParams(window.location.search)
  return {
    plateId: parseId(params.get('plate')),
    wellId: parseId(params.get('well')),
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

    const query = params.toString()
    window.history.pushState(null, '', query ? `?${query}` : window.location.pathname)
    setSelection(next)
  }, [])

  return { ...selection, select }
}
