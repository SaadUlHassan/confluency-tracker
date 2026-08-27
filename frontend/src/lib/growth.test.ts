import { describe, expect, it } from 'vitest'

import type { GrowthStatus, WellGrowth } from '../api/types'
import { describeGrowth, formatDelta } from './growth'

const STATUSES: GrowthStatus[] = ['no_data', 'stale', 'insufficient', 'slow', 'healthy']

function growth(status: GrowthStatus, delta: number | null, previous: number | null): WellGrowth {
  return {
    status,
    delta,
    elapsed_hours: delta === null ? null : 24,
    previous_value: previous,
    previous_recorded_at: previous === null ? null : '2026-08-26T09:00:00Z',
  }
}

describe('formatDelta', () => {
  it.each([
    [12, '+12 pp'],
    [0, '+0 pp'],
    [-3, '−3 pp'],
  ])('formats %s as %s', (delta, expected) => {
    expect(formatDelta(delta)).toBe(expected)
  })

  it('signs a stall as a gain rather than dropping the sign', () => {
    // "+0 pp" and "0 pp" read differently at a glance: the first is a
    // measurement, the second looks like a missing value.
    expect(formatDelta(0).startsWith('+')).toBe(true)
  })

  it('uses a minus sign rather than a hyphen for a shrinking well', () => {
    // At 0.72rem a hyphen is easy to miss, and missing it inverts the reading.
    expect(formatDelta(-3)).not.toContain('-')
  })
})

describe('describeGrowth', () => {
  it('gives every status something to say', () => {
    for (const status of STATUSES) {
      const sentence = describeGrowth(growth(status, status === 'slow' ? 2 : null, 40), 42)
      expect(sentence.length).toBeGreaterThan(0)
      expect(sentence).not.toMatch(/undefined|null|NaN/)
    }
  })

  it('separates "we cannot tell" from "growing fine"', () => {
    expect(describeGrowth(growth('stale', null, null), 40)).toMatch(/cannot be assessed/)
    expect(describeGrowth(growth('insufficient', null, null), 40)).toMatch(/nothing to compare/)
  })

  it('spells out the comparison rather than asserting the verdict', () => {
    expect(describeGrowth(growth('slow', 0, 11), 11)).toBe(
      'slow growth, 11% → 11%, +0 percentage points over 24 h',
    )
  })

  it('says point, not points, for a single percentage point', () => {
    expect(describeGrowth(growth('slow', 1, 40), 41)).toContain('+1 percentage point over')
  })
})
