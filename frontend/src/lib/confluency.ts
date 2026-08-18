/**
 * Display bands.
 *
 * These are presentation thresholds rather than domain truth, so the backend
 * does not send them. If a LIMS and a mobile client had to agree on the same
 * boundaries they would move server-side as configuration.
 */

export type Band = 'none' | 'very-low' | 'growing' | 'optimal' | 'over'

/** Note the asymmetry at 90: exactly 90 is optimal, and over-confluent starts above it. */
export function bandFor(value: number | null): Band {
  if (value === null) return 'none'
  if (value < 20) return 'very-low'
  if (value < 60) return 'growing'
  if (value <= 90) return 'optimal'
  return 'over'
}

/** Shown as text beside every well, so the bands never rely on colour alone. */
export const BAND_LABELS: Record<Band, string> = {
  none: 'No data',
  'very-low': 'Very low',
  growing: 'Growing',
  optimal: 'Ready for passage',
  over: 'Over-confluent',
}
