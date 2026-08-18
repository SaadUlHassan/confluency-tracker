import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import type { PlateDetail, PlateSummary } from './api/types'

const FORMAT = { name: '6-well', rows: 2, columns: 3 }

const SUMMARY: PlateSummary = {
  id: 1,
  name: 'PLT-001',
  seeded_at: '2026-08-12T09:00:00Z',
  format: FORMAT,
}

const PLATE: PlateDetail = {
  ...SUMMARY,
  wells: [
    ['A1', 0, 0],
    ['A2', 0, 1],
    ['A3', 0, 2],
    ['B1', 1, 0],
    ['B2', 1, 1],
    ['B3', 1, 2],
  ].map(([label, row, column], index) => ({
    id: index + 1,
    label: label as string,
    row_index: row as number,
    column_index: column as number,
    latest_measurement: null,
  })),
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
