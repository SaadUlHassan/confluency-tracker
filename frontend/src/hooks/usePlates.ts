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

export function usePlates() {
  return useQuery({ queryKey: queryKeys.plates, queryFn: api.listPlates })
}

export function usePlate(plateId: number | null) {
  return useQuery({
    queryKey: queryKeys.plate(plateId ?? 0),
    queryFn: () => api.getPlate(plateId as number),
    enabled: plateId !== null,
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
