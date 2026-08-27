import type { Well } from '../api/types'
import { BAND_LABELS, bandFor } from '../lib/confluency'
import { describeGrowth, formatDelta } from '../lib/growth'
import { absoluteTime, relativeTime } from '../lib/time'

interface Props {
  well: Well
  selected: boolean
  compact: boolean
  /** Focus mode is on and this well is not one of the flagged ones. */
  dimmed: boolean
  onSelect: (wellId: number) => void
}

/**
 * One well. A real button, so it is focusable and responds to Enter and Space
 * without any key handling of our own.
 *
 * Confluency and growth are separate axes -- a well can be over-confluent and
 * stalled at once -- so growth is an outline and a marker laid over the band
 * fill rather than a sixth band colour competing with it.
 */
export function WellCell({ well, selected, compact, dimmed, onSelect }: Props) {
  const latest = well.latest_measurement
  const band = bandFor(latest?.value ?? null)
  const growth = well.growth
  const slow = growth.status === 'slow'

  const reading = latest === null ? 'no reading' : `${latest.value} percent`
  const when = latest === null ? '' : `, recorded ${relativeTime(latest.recorded_at)}`
  const growthDescription = describeGrowth(growth, latest?.value ?? null)

  return (
    <button
      type="button"
      className="well"
      data-band={band}
      data-growth={growth.status}
      data-compact={compact || undefined}
      // Dimmed, never removed: a plate is a map of real plastic, and dropping
      // cells out of the grid destroys the position a scientist navigates by.
      data-dimmed={dimmed || undefined}
      aria-pressed={selected}
      aria-label={`Well ${well.label}, ${reading}${when}, ${growthDescription}`}
      // A compact cell drops the band, the delta and the timestamp for want of
      // room, so the title has to carry them for anyone hovering.
      title={
        latest === null
          ? `${well.label}: no readings`
          : `${well.label}: ${latest.value}% · ${BAND_LABELS[band]} · ${absoluteTime(latest.recorded_at)}\n${growthDescription}`
      }
      onClick={() => onSelect(well.id)}
    >
      <span className="well__label">
        {/* Marked in shape as well as colour, and the outline is dashed for the
            same reason: the flag has to survive greyscale and a colourblind
            reader. Hidden from assistive tech because the accessible name
            already says "slow growth" in words. */}
        {slow && (
          <span className="well__flag" aria-hidden="true">
            ▼
          </span>
        )}
        {well.label}
      </span>
      <span className="well__value">{latest === null ? '—' : `${latest.value}%`}</span>
      {/* The band is stated in words as well as colour: colour alone is not a
          usable signal, and this is a decision a scientist acts on. It stays
          put when a well is flagged -- confluency level is still worth knowing
          about a stalled well. */}
      <span className="well__band">{BAND_LABELS[band]}</span>
      {growth.delta !== null && (
        <span className="well__delta">
          {slow && <strong>Slow · </strong>}
          {formatDelta(growth.delta)}
        </span>
      )}
      {latest !== null && !compact && (
        <span className="well__time">{relativeTime(latest.recorded_at)}</span>
      )}
    </button>
  )
}
