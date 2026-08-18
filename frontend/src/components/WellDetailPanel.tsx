import { useState } from 'react'

import type { Measurement, Well } from '../api/types'
import { useCorrectMeasurement, useWellHistory } from '../hooks/usePlates'
import { absoluteTime, relativeTime } from '../lib/time'
import { MeasurementForm } from './MeasurementForm'

interface Props {
  plateId: number
  well: Well
}

export function WellDetailPanel({ plateId, well }: Props) {
  const history = useWellHistory(well.id)

  return (
    <aside className="panel" aria-label={`Readings for well ${well.label}`}>
      <MeasurementForm plateId={plateId} well={well} />

      <h3 className="panel__title">History</h3>

      {history.isPending && <p className="muted">Loading readings…</p>}
      {history.isError && (
        <p className="error" role="alert">
          Could not load readings: {history.error.message}
        </p>
      )}
      {history.isSuccess && history.data.length === 0 && (
        <p className="muted">No readings yet. The first one recorded will appear here.</p>
      )}
      {history.isSuccess && history.data.length > 0 && (
        <ol className="history">
          {history.data.map((reading) => (
            <HistoryRow key={reading.id} plateId={plateId} well={well} reading={reading} />
          ))}
        </ol>
      )}
    </aside>
  )
}

function HistoryRow({
  plateId,
  well,
  reading,
}: {
  plateId: number
  well: Well
  reading: Measurement
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(String(reading.value))
  const [reason, setReason] = useState('')

  const correct = useCorrectMeasurement(plateId, well.id)

  // Seed the inputs when the editor opens rather than when the row mounts, so
  // they reflect the reading as it stands now and not as it was first rendered.
  const startEditing = () => {
    setValue(String(reading.value))
    setReason('')
    correct.reset()
    setEditing(true)
  }

  const cancel = () => {
    setEditing(false)
    correct.reset()
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    correct.mutate(
      {
        measurementId: reading.id,
        value: Number(value),
        reason: reason.trim() === '' ? undefined : reason.trim(),
      },
      { onSuccess: () => setEditing(false) },
    )
  }

  return (
    <li className="history__row">
      {editing ? (
        <form className="history__edit" onSubmit={submit}>
          <label className="field field--inline">
            <span className="field__label">Corrected value (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              required
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              disabled={correct.isPending}
            />
          </label>
          <label className="field field--inline">
            <span className="field__label">Reason</span>
            <input
              type="text"
              value={reason}
              placeholder="Optional"
              onChange={(event) => setReason(event.target.value)}
              disabled={correct.isPending}
            />
          </label>
          <div className="history__actions">
            <button type="submit" className="button" disabled={correct.isPending}>
              {correct.isPending ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="button button--quiet"
              onClick={cancel}
              disabled={correct.isPending}
            >
              Cancel
            </button>
          </div>
          {correct.isError && (
            <p className="error" role="alert">
              {correct.error.message}
            </p>
          )}
        </form>
      ) : (
        <>
          <span className="history__value">{reading.value}%</span>
          <span className="history__when" title={absoluteTime(reading.recorded_at)}>
            {relativeTime(reading.recorded_at)}
          </span>
          {reading.was_corrected && (
            <span className="tag" title="This reading was corrected after it was entered">
              corrected
            </span>
          )}
          {reading.note !== '' && <span className="history__note">{reading.note}</span>}
          <button type="button" className="button button--quiet" onClick={startEditing}>
            Correct
          </button>
        </>
      )}
    </li>
  )
}
