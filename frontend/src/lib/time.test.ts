import { describe, expect, it } from 'vitest'

import { fromLocalInputValue, toLocalInputValue } from './time'

/**
 * A `datetime-local` input has no offset. Sending its value straight to an API
 * that stores UTC records the observation hours adrift for anyone outside UTC,
 * and the mistake is invisible to whoever writes it in a UTC environment.
 */
describe('datetime-local conversion', () => {
  it('runs in a zone with an offset, or these tests prove nothing', () => {
    expect(new Date('2026-08-17T12:00:00Z').getTimezoneOffset()).not.toBe(0)
  })

  it('reads the input as local time and sends UTC', () => {
    // 09:00 in New York during daylight saving is 13:00 UTC.
    expect(fromLocalInputValue('2026-08-17T09:00')).toBe('2026-08-17T13:00:00.000Z')
  })

  it('shows a UTC instant back in local time', () => {
    expect(toLocalInputValue(new Date('2026-08-17T13:00:00Z'))).toBe('2026-08-17T09:00')
  })

  it('round-trips, so a reading reopened for correction keeps its time', () => {
    const entered = '2026-08-17T09:00'
    expect(toLocalInputValue(new Date(fromLocalInputValue(entered)))).toBe(entered)
  })

  it('handles the winter offset too, not just the one in force today', () => {
    // 09:00 in New York in January is 14:00 UTC: a different offset.
    expect(fromLocalInputValue('2026-01-17T09:00')).toBe('2026-01-17T14:00:00.000Z')
  })
})
