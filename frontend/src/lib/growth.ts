/**
 * Wording for the growth verdict.
 *
 * Deliberately holds no thresholds. Unlike the display bands next door in
 * `confluency.ts` -- which are a presentation choice this client is free to
 * make -- "slow" is a rule a scientist stated and acts on, so the API decides
 * it and this file only says it out loud.
 */

import type { WellGrowth } from '../api/types'

/**
 * "+6 pp", "+0 pp", "−3 pp". Percentage *points*, because confluency is
 * already a percentage and "+6%" would read as a ratio.
 */
export function formatDelta(delta: number): string {
  // A real minus sign rather than a hyphen: at this size the two are hard to
  // tell apart, and the sign is the whole point of the number.
  return delta < 0 ? `−${Math.abs(delta)} pp` : `+${delta} pp`
}

/**
 * A full sentence for tooltips and accessible names, spelling out "percentage
 * points" so the `pp` on the cell is never the only explanation.
 */
export function describeGrowth(growth: WellGrowth, latestValue: number | null): string {
  if (growth.status === 'no_data') return 'never measured'
  if (growth.status === 'stale') {
    return 'not measured in the last 2 days, so growth cannot be assessed'
  }
  if (growth.status === 'insufficient') {
    return 'only one reading, so there is nothing to compare against'
  }

  const delta = growth.delta ?? 0
  const points = `${delta >= 0 ? '+' : ''}${delta} percentage ${Math.abs(delta) === 1 ? 'point' : 'points'}`
  const change = `${growth.previous_value}% → ${latestValue}%`
  const over = `over ${Math.round(growth.elapsed_hours ?? 0)} h`

  return growth.status === 'slow'
    ? `slow growth, ${change}, ${points} ${over}`
    : `${change}, ${points} ${over}`
}
