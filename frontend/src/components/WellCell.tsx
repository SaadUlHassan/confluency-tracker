import type { Well } from '../api/types'
import { BAND_LABELS, bandFor } from '../lib/confluency'
import { absoluteTime, relativeTime } from '../lib/time'

interface Props {
  well: Well
  selected: boolean
  compact: boolean
  onSelect: (wellId: number) => void
}

/**
 * One well. A real button, so it is focusable and responds to Enter and Space
 * without any key handling of our own.
 */
export function WellCell({ well, selected, compact, onSelect }: Props) {
  const latest = well.latest_measurement
  const band = bandFor(latest?.value ?? null)
  const reading = latest === null ? 'no reading' : `${latest.value} percent`
  const when = latest === null ? '' : `, recorded ${relativeTime(latest.recorded_at)}`

  return (
    <button
      type="button"
      className="well"
      data-band={band}
      data-compact={compact || undefined}
      aria-pressed={selected}
      aria-label={`Well ${well.label}, ${reading}${when}`}
      // A compact cell drops the band and the timestamp for want of room, so
      // the title has to carry them for anyone hovering.
      title={
        latest === null
          ? `${well.label}: no readings`
          : `${well.label}: ${latest.value}% · ${BAND_LABELS[band]} · ${absoluteTime(latest.recorded_at)}`
      }
      onClick={() => onSelect(well.id)}
    >
      <span className="well__label">{well.label}</span>
      <span className="well__value">{latest === null ? '—' : `${latest.value}%`}</span>
      {/* The band is stated in words as well as colour: colour alone is not a
          usable signal, and this is a decision a scientist acts on. */}
      <span className="well__band">{BAND_LABELS[band]}</span>
      {latest !== null && !compact && (
        <span className="well__time">{relativeTime(latest.recorded_at)}</span>
      )}
    </button>
  )
}
