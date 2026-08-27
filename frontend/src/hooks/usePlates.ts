import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '../api/client'
import type { CorrectMeasurementBody, RecordMeasurementBody } from '../api/types'

/**
 * Server state lives entirely in TanStack Query; there is no client store.
 *
 * Writing a reading changes two things a scientist is looking at -- the well's
 * history and the plate grid's latest value -- so both keys are invalidated
 * together. That is what refreshes the grid without a page reload.
 */
export const queryKeys = {
  plates: ['plates'] as const,
  plate: (plateId: number) => ['plate', plateId] as const,
  wellHistory: (wellId: number) => ['well', wellId, 'measurements'] as const,
}

/**
 * The plate payload is the one thing here that goes out of date on its own.
 *
 * Every other response is a fact that changes only when somebody writes, and a
 * write invalidates its key explicitly. A growth verdict is different: the
 * server decides it against its own clock, so a well silently becomes `stale`
 * once its latest reading passes the two-day window, with nothing written
 * anywhere. Left alone, a tab open at the bench keeps saying "Slow" -- act on
 * this well -- long after the honest answer became "not measured recently".
 *
 * Fifteen minutes of lateness against a two-day boundary is under 1% and
 * nothing a scientist could act on wrongly. Timing the refetch to land exactly
 * on the next well's boundary would be precise about something no one can
 * perceive, at the cost of a timer per plate that has to be recomputed on
 * every write.
 */
const PLATE_REFRESH_INTERVAL = 15 * 60 * 1000

export function usePlates() {
  return useQuery({ queryKey: queryKeys.plates, queryFn: api.listPlates })
}

export function usePlate(plateId: number | null) {
  return useQuery({
    queryKey: queryKeys.plate(plateId ?? 0),
    queryFn: () => api.getPlate(plateId as number),
    enabled: plateId !== null,
    refetchInterval: PLATE_REFRESH_INTERVAL,
    // Covers the gap the interval cannot: someone walks back to a tab that has
    // been sitting in the background, and the verdicts are right immediately
    // rather than within the next quarter of an hour.
    refetchOnWindowFocus: true,
  })
}

export function useWellHistory(wellId: number | null) {
  return useQuery({
    queryKey: queryKeys.wellHistory(wellId ?? 0),
    queryFn: () => api.getWellHistory(wellId as number),
    enabled: wellId !== null,
  })
}

function useRefreshAfterWrite(plateId: number | null, wellId: number | null) {
  const queryClient = useQueryClient()

  return async () => {
    await Promise.all([
      plateId === null
        ? Promise.resolve()
        : queryClient.invalidateQueries({ queryKey: queryKeys.plate(plateId) }),
      wellId === null
        ? Promise.resolve()
        : queryClient.invalidateQueries({ queryKey: queryKeys.wellHistory(wellId) }),
    ])
  }
}

export function useRecordMeasurement(plateId: number | null, wellId: number | null) {
  const refresh = useRefreshAfterWrite(plateId, wellId)

  return useMutation({
    mutationFn: (body: RecordMeasurementBody) => api.recordMeasurement(wellId as number, body),
    onSuccess: refresh,
  })
}

export function useCorrectMeasurement(plateId: number | null, wellId: number | null) {
  const refresh = useRefreshAfterWrite(plateId, wellId)

  return useMutation({
    mutationFn: ({ measurementId, ...body }: CorrectMeasurementBody & { measurementId: number }) =>
      api.correctMeasurement(measurementId, body),
    onSuccess: refresh,
  })
}
