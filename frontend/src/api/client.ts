import type {
  CorrectMeasurementBody,
  Measurement,
  PlateDetail,
  PlateSummary,
  RecordMeasurementBody,
} from './types'

/** Carries the status so callers can tell a validation failure from an outage. */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface PydanticIssue {
  loc: (string | number)[]
  msg: string
}

/**
 * The API reports domain failures as `{detail: "..."}` and schema failures as
 * `{detail: [...]}`. Both have to end up as something a scientist can read
 * beside the field they just filled in.
 */
async function messageFrom(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    const detail = (body as { detail?: unknown }).detail

    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      return (detail as PydanticIssue[]).map((issue) => issue.msg).join('; ')
    }
  } catch {
    // Not JSON: fall through to the status text.
  }
  return response.statusText || 'Request failed'
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
  })

  if (!response.ok) throw new ApiError(response.status, await messageFrom(response))

  return (await response.json()) as T
}

export const api = {
  listPlates: () => request<PlateSummary[]>('/api/plates'),

  getPlate: (plateId: number) => request<PlateDetail>(`/api/plates/${plateId}`),

  getWellHistory: (wellId: number) => request<Measurement[]>(`/api/wells/${wellId}/measurements`),

  recordMeasurement: (wellId: number, body: RecordMeasurementBody) =>
    request<Measurement>(`/api/wells/${wellId}/measurements`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  correctMeasurement: (measurementId: number, body: CorrectMeasurementBody) =>
    request<Measurement>(`/api/measurements/${measurementId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
}
