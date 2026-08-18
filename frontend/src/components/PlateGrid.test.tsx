import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { PlateDetail, Well } from '../api/types'
import { PlateGrid } from './PlateGrid'

function well(id: number, label: string, row: number, column: number, value: number | null): Well {
  return {
    id,
    label,
    row_index: row,
    column_index: column,
    latest_measurement:
      value === null ? null : { id: id * 10, value, recorded_at: '2026-08-18T09:00:00Z' },
  }
}

const PLATE: PlateDetail = {
  id: 1,
  name: 'PLT-001',
  seeded_at: '2026-08-12T09:00:00Z',
  format: { name: '6-well', rows: 2, columns: 3 },
  wells: [
    well(1, 'A1', 0, 0, 88),
    well(2, 'A2', 0, 1, 45),
    well(3, 'A3', 0, 2, null),
    well(4, 'B1', 1, 0, 11),
    well(5, 'B2', 1, 1, 97),
    well(6, 'B3', 1, 2, 90),
  ],
}

describe('PlateGrid', () => {
  it('renders every well, including one that has never been measured', () => {
    render(<PlateGrid plate={PLATE} selectedWellId={null} onSelectWell={vi.fn()} />)

    expect(screen.getAllByRole('button')).toHaveLength(6)
  })

  it('shows a well with no readings as no data rather than a broken number', () => {
    render(<PlateGrid plate={PLATE} selectedWellId={null} onSelectWell={vi.fn()} />)

    const empty = screen.getByRole('button', { name: /Well A3/ })

    expect(within(empty).getByText('No data')).toBeDefined()
    expect(empty.textContent).not.toMatch(/NaN|undefined|null/)
    expect(empty.textContent).not.toMatch(/\d+%/)
  })

  it('describes each well for a screen reader without relying on colour', () => {
    render(<PlateGrid plate={PLATE} selectedWellId={null} onSelectWell={vi.fn()} />)

    expect(screen.getByRole('button', { name: /Well A1, 88 percent/ })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Well A3, no reading' })).toBeDefined()
  })

  it('states the band in text, so colour is never the only signal', () => {
    render(<PlateGrid plate={PLATE} selectedWellId={null} onSelectWell={vi.fn()} />)

    // B3 is exactly 90, which is the boundary that is easy to get wrong.
    const boundary = screen.getByRole('button', { name: /Well B3/ })
    expect(within(boundary).getByText('Ready for passage')).toBeDefined()
    expect(
      within(screen.getByRole('button', { name: /Well B2/ })).getByText('Over-confluent'),
    ).toBeDefined()
  })

  it('lays the grid out from the format rather than from the wells present', () => {
    const { container } = render(
      <PlateGrid plate={PLATE} selectedWellId={null} onSelectWell={vi.fn()} />,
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
        return well(index + 1, `${'ABCDEFGH'[row]}${column + 1}`, row, column, value)
      }),
    }

    const { container } = render(
      <PlateGrid plate={dense} selectedWellId={null} onSelectWell={vi.fn()} />,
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
    const control = screen.getByRole('button', { name: 'Well A12, no reading' })
    expect(control.textContent).not.toMatch(/NaN|undefined|\d+%/)
    expect(control.getAttribute('title')).toBe('A12: no readings')

    // Compact hides the band text, so the title carries it instead.
    expect(screen.getByRole('button', { name: /Well A1,/ }).getAttribute('title')).toMatch(
      /^A1: 50% · Growing · /,
    )
  })

  it('marks the selected well as pressed', () => {
    render(<PlateGrid plate={PLATE} selectedWellId={4} onSelectWell={vi.fn()} />)

    expect(screen.getByRole('button', { name: /Well B1/ }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(screen.getByRole('button', { name: /Well A1/ }).getAttribute('aria-pressed')).toBe(
      'false',
    )
  })
})
