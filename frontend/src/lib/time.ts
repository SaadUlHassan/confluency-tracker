/** Timestamps arrive from the API as UTC ISO strings and are shown locally. */

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
const absolute = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

/** "6 hours ago", "yesterday". Coarse on purpose: readings are ~daily. */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const seconds = (new Date(iso).getTime() - now.getTime()) / 1000

  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return 'just now'
}

/** The exact time, for tooltips and for anyone who needs the real value. */
export function absoluteTime(iso: string): string {
  return absolute.format(new Date(iso))
}

/**
 * Format a Date for a `datetime-local` input, which works in local time.
 * `toISOString` would shift it by the timezone offset and show the wrong clock.
 */
export function toLocalInputValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16)
}

/**
 * Turn a `datetime-local` value back into an instant.
 * The input has no offset, so it is read as local time and sent as UTC --
 * without this a scientist outside UTC would record readings hours adrift.
 */
export function fromLocalInputValue(value: string): string {
  return new Date(value).toISOString()
}
