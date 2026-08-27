import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import type { PlateDetail, PlateSummary, WellGrowth } from './api/types'

const FORMAT = { name: '6-well', rows: 2, columns: 3 }

const SUMMARY: PlateSummary = {
  id: 1,
  name: 'PLT-001',
  seeded_at: '2026-08-12T09:00:00Z',
  format: FORMAT,
}

const NO_DATA: WellGrowth = {
  status: 'no_data',
  delta: null,
  elapsed_hours: null,
  previous_value: null,
  previous_recorded_at: null,
}

/** Two stalled wells, because the brief is explicit that there can be several. */
const SLOW: WellGrowth = {
  status: 'slow',
  delta: 1,
  elapsed_hours: 24,
  previous_value: 10,
  previous_recorded_at: '2026-08-17T09:00:00Z',
}

const SLOW_WELLS = ['A2', 'B1']

const PLATE: PlateDetail = {
  ...SUMMARY,
  wells: [
    ['A1', 0, 0],
    ['A2', 0, 1],
    ['A3', 0, 2],
    ['B1', 1, 0],
    ['B2', 1, 1],
    ['B3', 1, 2],
  ].map(([label, row, column], index) => {
    const slow = SLOW_WELLS.includes(label as string)
    return {
      id: index + 1,
      label: label as string,
      row_index: row as number,
      column_index: column as number,
      latest_measurement: slow
        ? { id: index + 100, value: 11, recorded_at: '2026-08-18T09:00:00Z' }
        : null,
      growth: slow ? SLOW : NO_DATA,
    }
  }),
}

function respond(data: unknown) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(data),
  } as Response)
}

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) => {
      if (path === '/api/plates') return respond([SUMMARY])
      if (path === '/api/plates/1') return respond(PLATE)
      if (/^\/api\/wells\/\d+\/measurements$/.test(path)) return respond([])
      throw new Error(`unexpected request: ${path}`)
    }),
  )
})

afterEach(() => vi.unstubAllGlobals())

const confluencyInput = () => screen.getByLabelText('Confluency (%)') as HTMLInputElement

describe('selecting a well', () => {
  it('does not carry a half-typed reading over to the next well', async () => {
    // The failure this guards against is silent and lands in the database:
    // the form kept A1's value while the heading said A2, so pressing Record
    // filed the reading against the wrong well.
    renderApp()

    fireEvent.click(await screen.findByRole('button', { name: /Well A1/ }))
    await screen.findByText(/Record a reading for A1/)

    fireEvent.change(confluencyInput(), { target: { value: '77' } })
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'about A1' } })
    expect(confluencyInput().value).toBe('77')

    fireEvent.click(screen.getByRole('button', { name: /Well A2/ }))
    await screen.findByText(/Record a reading for A2/)

    expect(confluencyInput().value).toBe('')
    expect((screen.getByLabelText('Note') as HTMLInputElement).value).toBe('')
  })

  it('puts the selection in the URL so a reload keeps the view', async () => {
    renderApp()

    fireEvent.click(await screen.findByRole('button', { name: /Well B2/ }))

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search)
      expect(params.get('plate')).toBe('1')
      expect(params.get('well')).toBe('5')
    })
  })

  it('opens the well named in the URL on first render', async () => {
    window.history.replaceState(null, '', '/?plate=1&well=3')

    renderApp()

    expect(await screen.findByText(/Record a reading for A3/)).toBeDefined()
  })
})

describe('reviewing slow growth', () => {
  const toggle = () => screen.getByRole('button', { name: 'Focus slow growth' })

  it('counts the slow wells without being asked to', async () => {
    // Always on, because a stalled well missed for want of pressing a button
    // is two more days of incubator time gone.
    renderApp()

    expect(await screen.findByRole('status')).toBeDefined()
    expect(screen.getByRole('status').textContent).toMatch(
      /2 wells grew under 5% between their last two readings/,
    )
  })

  it('says how many wells it could not assess', async () => {
    // "0 slow" means something quite different when four wells have never
    // been measured, so the qualifier is part of the answer.
    renderApp()

    expect((await screen.findByRole('status')).textContent).toMatch(/4 not assessable/)
  })

  it('keeps the toggle label fixed and reports its state through aria-pressed', async () => {
    // A toggle whose label changes with its state is announced twice and
    // understood once (ARIA APG, button pattern).
    renderApp()

    await screen.findByRole('button', { name: /Well A1/ })
    expect(toggle().getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(toggle())

    await waitFor(() => expect(toggle().getAttribute('aria-pressed')).toBe('true'))
    expect(new URLSearchParams(window.location.search).get('slow')).toBe('1')
  })

  it('plays down the other wells without removing any of them', async () => {
    const { container } = renderApp()

    await screen.findByRole('button', { name: /Well A1/ })
    fireEvent.click(toggle())

    await waitFor(() => expect(container.querySelectorAll('.well[data-dimmed]')).toHaveLength(4))
    expect(container.querySelectorAll('.well')).toHaveLength(6)
  })

  it('names the flagged wells and jumps to the one picked', async () => {
    // On a 96-well plate a count is useless without a way to reach the cells.
    renderApp()

    const chips = within(await screen.findByRole('list', { name: 'Wells growing slowly' }))
    fireEvent.click(chips.getByRole('button', { name: /B1/ }))

    expect(await screen.findByText(/Record a reading for B1/)).toBeDefined()
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('well')).toBe('4'))
  })

  it('refetches the plate on its own, because verdicts expire without a write', async () => {
    // A growth verdict is decided against the server's clock, so a well turns
    // `stale` with nothing written anywhere. A tab left open at the bench would
    // otherwise keep saying "Slow" -- act on this well -- long after the honest
    // answer became "not measured recently".
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderApp()
      await screen.findByRole('button', { name: /Well A1/ })

      const plateFetches = () =>
        (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
          ([path]) => path === '/api/plates/1',
        ).length

      expect(plateFetches()).toBe(1)

      await vi.advanceTimersByTimeAsync(16 * 60 * 1000)

      expect(plateFetches()).toBeGreaterThan(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not dim a whole plate that has nothing to focus on', async () => {
    // A pasted `?slow=1` link aimed at a plate that has since recovered must
    // not black out every well and emphasise nothing.
    window.history.replaceState(null, '', '/?plate=1&slow=1')
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string) => {
        if (path === '/api/plates') return respond([SUMMARY])
        if (path === '/api/plates/1') {
          return respond({
            ...PLATE,
            wells: PLATE.wells.map((well) => ({ ...well, growth: NO_DATA })),
          })
        }
        if (/^\/api\/wells\/\d+\/measurements$/.test(path)) return respond([])
        throw new Error(`unexpected request: ${path}`)
      }),
    )

    const { container } = renderApp()

    await screen.findByRole('button', { name: /Well A1/ })
    expect(container.querySelectorAll('.well[data-dimmed]')).toHaveLength(0)
    expect(toggle().getAttribute('aria-pressed')).toBe('false')
  })
})
