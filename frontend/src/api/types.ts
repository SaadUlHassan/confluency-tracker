/**
 * The API contract, mirrored by hand.
 *
 * `openapi-typescript` would generate this from Ninja's schema, but its current
 * release pins TypeScript ^5 while this project is on 6. Forcing the install
 * would leave `npm ci` unable to reproduce the tree for anyone cloning the
 * repo, and downgrading TypeScript to suit a codegen tool is the wrong trade.
 * The surface is five endpoints, so it is mirrored here instead; a larger API
 * would justify revisiting.
 */

export interface PlateFormat {
  name: string
  rows: number
  columns: number
}

export interface LatestMeasurement {
  id: number
  value: number
  recorded_at: string
}

export interface Well {
  id: number
  label: string
  row_index: number
  column_index: number
  latest_measurement: LatestMeasurement | null
}

export interface PlateSummary {
  id: number
  name: string
  seeded_at: string
  format: PlateFormat
}

export interface PlateDetail extends PlateSummary {
  wells: Well[]
}

export interface Measurement {
  id: number
  value: number
  recorded_at: string
  created_at: string
  note: string
  was_corrected: boolean
}

export interface RecordMeasurementBody {
  value: number
  recorded_at?: string
  note?: string
}

export interface CorrectMeasurementBody {
  value: number
  recorded_at?: string
  reason?: string
}
