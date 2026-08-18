import { describe, expect, it } from 'vitest'

import { type Band, bandFor } from './confluency'

describe('bandFor', () => {
  // Every boundary the brief specifies, including both sides of each one.
  // The asymmetry at 90 is the point: 90 is still optimal, 91 is over-confluent.
  const BOUNDARIES: ReadonlyArray<readonly [number | null, Band]> = [
    [0, 'very-low'],
    [19, 'very-low'],
    [20, 'growing'],
    [59, 'growing'],
    [60, 'optimal'],
    [90, 'optimal'],
    [91, 'over'],
    [100, 'over'],
    [null, 'none'],
  ]

  it.each(BOUNDARIES)('classifies %s as %s', (value, expected) => {
    expect(bandFor(value)).toBe(expected)
  })

  it('treats 90 and 91 as different bands', () => {
    expect(bandFor(90)).not.toBe(bandFor(91))
  })

  it('separates an empty well from a well never measured', () => {
    expect(bandFor(0)).toBe('very-low')
    expect(bandFor(null)).toBe('none')
  })
})
