import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { GrowthStatus, PlateDetail, Well, WellGrowth } from '../api/types'
import { PlateGrid } from './PlateGrid'

/** The verdict as the API sends it; the grid never recomputes it. */
function growth(status: GrowthStatus, delta: number | null = null, previous = 0): WellGrowth {
  return {
    status,
    delta,
    elapsed_hours: delta === null ? null : 24,
    previous_value: delta === null ? null : previous,
    previous_recorded_at: delta === null ? null : '2026-08-17T09:00:00Z',
  }
}

function well(
  id: number,
  label: string,
  row: number,
  column: number,
  value: number | null,
  wellGrowth: WellGrowth = growth('no_data'),
): Well {
  return {
    id,
    label,
    row_index: row,
    column_index: column,
    latest_measurement:
      value === null ? null : { id: id * 10, value, recorded_at: '2026-08-18T09:00:00Z' },
    growth: wellGrowth,
  }
}

const PLATE: PlateDetail = {
  id: 1,
  name: 'PLT-001',
  seeded_at: '2026-08-12T09:00:00Z',
  format: { name: '6-well', rows: 2, columns: 3 },
  wells: [
    well(1, 'A1', 0, 0, 88, growth('healthy', 12, 76)),
    well(2, 'A2', 0, 1, 45, growth('healthy', 6, 39)),
    well(3, 'A3', 0, 2, null, growth('no_data')),
    well(4, 'B1', 1, 0, 11, growth('slow', 0, 11)),
    well(5, 'B2', 1, 1, 97, growth('healthy', 8, 89)),
    // Over-confluent and stalled at once: the two axes must both survive.
    well(6, 'B3', 1, 2, 90, growth('slow', 2, 88)),
  ],
}

describe('PlateGrid', () => {
  it('renders every well, including one that has never been measured', () => {
    render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    expect(screen.getAllByRole('button')).toHaveLength(6)
  })

  it('shows a well with no readings as no data rather than a broken number', () => {
    render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    const empty = screen.getByRole('button', { name: /Well A3/ })

    expect(within(empty).getByText('No data')).toBeDefined()
    expect(empty.textContent).not.toMatch(/NaN|undefined|null/)
    expect(empty.textContent).not.toMatch(/\d+%/)
  })

  it('describes each well for a screen reader without relying on colour', () => {
    render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    expect(screen.getByRole('button', { name: /Well A1, 88 percent/ })).toBeDefined()
    expect(
      screen.getByRole('button', { name: 'Well A3, no reading, never measured' }),
    ).toBeDefined()
  })

  it('states the band in text, so colour is never the only signal', () => {
    render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    // B3 is exactly 90, which is the boundary that is easy to get wrong.
    const boundary = screen.getByRole('button', { name: /Well B3/ })
    expect(within(boundary).getByText('Ready for passage')).toBeDefined()
    expect(
      within(screen.getByRole('button', { name: /Well B2/ })).getByText('Over-confluent'),
    ).toBeDefined()
  })

  it('lays the grid out from the format rather than from the wells present', () => {
    const { container } = render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    const grid = container.querySelector('.plate') as HTMLElement
    expect(grid.style.getPropertyValue('--columns')).toBe('3')
  })

  it('switches to compact cells for a denser format', () => {
    const dense: PlateDetail = {
      ...PLATE,
      format: { name: '96-well', rows: 8, columns: 12 },
      wells: Array.from({ length: 96 }, (_, index) => {
        const row = Math.floor(index / 12)
        const column = index % 12
        // Column 12 is the unseeded control column.
        const value = column === 11 ? null : 50
        // A2 lags: the edge-row effect the 96-well seed reproduces.
        const verdict =
          value === null
            ? growth('no_data')
            : index === 1
              ? growth('slow', 1, 49)
              : growth('healthy', 20, 30)
        return well(index + 1, `${'ABCDEFGH'[row]}${column + 1}`, row, column, value, verdict)
      }),
    }

    const { container } = render(
      <PlateGrid plate={dense} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    expect(screen.getAllByRole('button')).toHaveLength(96)
    expect(
      (container.querySelector('.plate') as HTMLElement).style.getPropertyValue('--columns'),
    ).toBe('12')

    const cells = container.querySelectorAll('.well')
    expect(cells[0].getAttribute('data-compact')).toBe('true')

    // jsdom cannot measure layout, but it can hold the mechanism in place: a
    // dense plate scrolls rather than squeezing its cells past legibility on a
    // narrow screen. Remove the wrapper and 12 columns collapse to 20px.
    expect(container.querySelector('.plate-scroll > .plate')).not.toBeNull()

    // The control column still has to read as no data rather than a number.
    const control = screen.getByRole('button', { name: 'Well A12, no reading, never measured' })
    expect(control.textContent).not.toMatch(/NaN|undefined|\d+%/)
    expect(control.getAttribute('title')).toBe('A12: no readings')

    // Compact hides the band text, so the title carries it instead.
    expect(screen.getByRole('button', { name: /Well A1,/ }).getAttribute('title')).toMatch(
      /^A1: 50% · Growing · /,
    )

    // A compact cell has no room for the words, so the flag has to survive as
    // the marker plus the title. Losing it here is losing the feature on the
    // plate size that needs it most.
    const flagged = screen.getByRole('button', { name: /Well A2,/ })
    expect(flagged.getAttribute('data-growth')).toBe('slow')
    expect(flagged.querySelector('.well__flag')).not.toBeNull()
    expect(flagged.getAttribute('title')).toMatch(/slow growth, 49% → 50%, \+1 percentage point/)
  })

  it('marks a slow well without disturbing its confluency band', () => {
    render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    // B3 is over-confluent *and* stalled. Two independent axes, so the band
    // must still read as it did before growth existed.
    const both = screen.getByRole('button', { name: /Well B3/ })
    expect(both.getAttribute('data-growth')).toBe('slow')
    expect(within(both).getByText('Ready for passage')).toBeDefined()
    expect(within(both).getByText('Slow ·')).toBeDefined()
    expect(both.textContent).toMatch(/\+2 pp/)

    const healthy = screen.getByRole('button', { name: /Well A1/ })
    expect(healthy.getAttribute('data-growth')).toBe('healthy')
    expect(healthy.textContent).not.toMatch(/Slow/)
  })

  it('says slow growth in words, so the marker is never colour alone', () => {
    render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    expect(
      screen.getByRole('button', {
        name: /Well B1, 11 percent, .*slow growth, 11% → 11%, \+0 percentage points over 24 h$/,
      }),
    ).toBeDefined()

    // "we cannot tell" and "growing fine" have to sound different too.
    expect(
      screen.getByRole('button', {
        name: /Well A2, .*39% → 45%, \+6 percentage points over 24 h$/,
      }),
    ).toBeDefined()
  })

  it('dims the rest in focus mode rather than removing them', () => {
    // Filtering a plate would be the obvious implementation and the wrong one:
    // a well is a physical location, and a grid that reflows no longer says
    // where B1 is.
    const { container } = render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={true} onSelectWell={vi.fn()} />,
    )

    expect(screen.getAllByRole('button')).toHaveLength(6)

    const dimmed = container.querySelectorAll('.well[data-dimmed]')
    expect(Array.from(dimmed, (cell) => cell.getAttribute('data-growth')).sort()).toEqual([
      'healthy',
      'healthy',
      'healthy',
      'no_data',
    ])

    expect(screen.getByRole('button', { name: /Well B1/ }).getAttribute('data-dimmed')).toBeNull()
    expect(screen.getByRole('button', { name: /Well B3/ }).getAttribute('data-dimmed')).toBeNull()
  })

  it('leaves every well in place when focus mode is off', () => {
    const { container } = render(
      <PlateGrid plate={PLATE} selectedWellId={null} focusSlow={false} onSelectWell={vi.fn()} />,
    )

    expect(container.querySelectorAll('.well[data-dimmed]')).toHaveLength(0)
  })

  it('marks the selected well as pressed', () => {
    render(<PlateGrid plate={PLATE} selectedWellId={4} focusSlow={false} onSelectWell={vi.fn()} />)

    expect(screen.getByRole('button', { name: /Well B1/ }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(screen.getByRole('button', { name: /Well A1/ }).getAttribute('aria-pressed')).toBe(
      'false',
    )
  })
})
