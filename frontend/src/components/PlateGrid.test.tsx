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
