import { useState } from 'react'

import type { Well } from '../api/types'
import { useRecordMeasurement } from '../hooks/usePlates'
import { fromLocalInputValue, toLocalInputValue } from '../lib/time'

interface Props {
  plateId: number
  well: Well
}

/**
 * Record one reading. No form library: a number, an optional time and an
 * optional note do not need one, and the browser already validates the range.
 */
export function MeasurementForm({ plateId, well }: Props) {
  const [value, setValue] = useState('')
  const [observedAt, setObservedAt] = useState('')
  const [note, setNote] = useState('')

  const record = useRecordMeasurement(plateId, well.id)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    record.mutate(
      {
        value: Number(value),
        // Omitted rather than sent empty, so the server stamps it.
        recorded_at: observedAt === '' ? undefined : fromLocalInputValue(observedAt),
        note: note.trim() === '' ? undefined : note.trim(),
      },
      {
        onSuccess: () => {
          setValue('')
          setObservedAt('')
          setNote('')
        },
      },
    )
  }

  return (
    <form className="form" onSubmit={submit}>
      <h3 className="form__title">Record a reading for {well.label}</h3>

      <label className="field">
        <span className="field__label">Confluency (%)</span>
        <input
          type="number"
          min={0}
          max={100}
          step={1}
          required
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={record.isPending}
        />
      </label>

      <label className="field">
        <span className="field__label">Observed at</span>
        <input
          type="datetime-local"
          value={observedAt}
          max={toLocalInputValue(new Date())}
          onChange={(event) => setObservedAt(event.target.value)}
          disabled={record.isPending}
        />
        <span className="field__hint">Leave blank for now.</span>
      </label>

      <label className="field">
        <span className="field__label">Note</span>
        <input
          type="text"
          value={note}
          placeholder="Optional"
          onChange={(event) => setNote(event.target.value)}
          disabled={record.isPending}
        />
      </label>

      <button type="submit" className="button" disabled={record.isPending || value === ''}>
        {record.isPending ? 'Recording…' : 'Record'}
      </button>

      {record.isError && (
        <p className="error" role="alert">
          {record.error.message}
        </p>
      )}
    </form>
  )
}
