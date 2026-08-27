import type { PlateDetail } from '../api/types'
import { WellCell } from './WellCell'

interface Props {
  plate: PlateDetail
  selectedWellId: number | null
  /** Play down every well that is not growing slowly. */
  focusSlow: boolean
  onSelectWell: (wellId: number) => void
}

/**
 * The plate, laid out from the geometry the server sent.
 *
 * The grid is sized by `format.rows`/`format.columns` rather than by whatever
 * wells happen to be present, so a denser format is a CSS variable rather than
 * a rewrite. Wells arrive already ordered by position.
 *
 * Focus mode dims rather than filters, so the geometry never changes: A1 is
 * always the top-left cell whatever is being looked for.
 */
export function PlateGrid({ plate, selectedWellId, focusSlow, onSelectWell }: Props) {
  const { rows, columns } = plate.format
  const compact = columns > 6

  const columnHeaders = Array.from({ length: columns }, (_, index) => index + 1)

  // Row letters are taken off the labels the server already produced rather
  // than derived again here. Duplicating the rule would mean two places to fix
  // when a format runs past Z into AA.
  const rowHeaders = plate.wells
    .filter((well) => well.column_index === 0)
    .map((well) => well.label.replace(/\d+$/, ''))

  return (
    <div className="plate-scroll">
      <div className="plate" style={{ '--columns': columns } as React.CSSProperties}>
        <div className="plate__corner" aria-hidden="true" />
        {columnHeaders.map((column) => (
          <div key={`column-${column}`} className="plate__header" aria-hidden="true">
            {column}
          </div>
        ))}

        {Array.from({ length: rows }, (_, rowIndex) => (
          <Row
            key={rowHeaders[rowIndex]}
            label={rowHeaders[rowIndex]}
            wells={plate.wells.filter((well) => well.row_index === rowIndex)}
            selectedWellId={selectedWellId}
            compact={compact}
            focusSlow={focusSlow}
            onSelectWell={onSelectWell}
          />
        ))}
      </div>
    </div>
  )
}

function Row({
  label,
  wells,
  selectedWellId,
  compact,
  focusSlow,
  onSelectWell,
}: {
  label: string
  wells: PlateDetail['wells']
  selectedWellId: number | null
  compact: boolean
  focusSlow: boolean
  onSelectWell: (wellId: number) => void
}) {
  return (
    <>
      <div className="plate__header" aria-hidden="true">
        {label}
      </div>
      {wells.map((well) => (
        <WellCell
          key={well.id}
          well={well}
          selected={well.id === selectedWellId}
          compact={compact}
          dimmed={focusSlow && well.growth.status !== 'slow'}
          onSelect={onSelectWell}
        />
      ))}
    </>
  )
}
