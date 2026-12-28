import type { Writer } from './wire'

const MINUTE = 60_000
const DAY = 1440 * MINUTE
const YEAR = 365.2425 * DAY
const LOOK = 28 * DAY

export interface Change {
  at: number
  minutes: number
}

export const minutesAt = (time: number): number => -new Date(time).getTimezoneOffset()

export const zoneName = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone

function turn(from: number, to: number): number {
  const before = minutesAt(from)
  while (to - from > MINUTE) {
    const middle = Math.floor((from + to) / 2 / MINUTE) * MINUTE
    if (minutesAt(middle) === before) from = middle
    else to = middle
  }
  return to
}

export function zoneChanges(now: number): Change[] {
  const first = Math.max(0, Math.floor((now - 10 * YEAR) / MINUTE) * MINUTE)
  const last = now + 2 * YEAR
  const changes = [{ at: first, minutes: minutesAt(first) }]
  for (let from = first; from < last; from += LOOK) {
    if (minutesAt(from) === minutesAt(from + LOOK)) continue
    const at = turn(from, from + LOOK)
    changes.push({ at, minutes: minutesAt(at) })
  }
  return changes
}

export function writeZone(input: Writer, now: number): void {
  const changes = zoneChanges(now)
  input.word(changes.length)
  for (const { at, minutes } of changes) {
    input.word(at / 1000)
    input.word(minutes)
  }
}
