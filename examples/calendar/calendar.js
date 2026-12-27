const REACH = 31

export function calendarModule({ calendar, android, now = () => new Date() }) {
  return {
    async access() {
      const { granted } = await calendar.requestCalendarPermissionsAsync()
      return granted
    },
    async day(shift) {
      const today = now()
      const midnight = (days) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + shift + days)
      const start = midnight(0)
      const end = midnight(1)
      const ids = (await calendar.getCalendarsAsync('event')).map((each) => each.id)
      const near = ids.length ? await calendar.getEventsAsync(ids, midnight(-REACH), midnight(1 + REACH)) : []
      const events = near
        .map((event) => ({ ...event, from: new Date(event.startDate), to: new Date(event.endDate) }))
        .filter((event) => (event.allDay ? coversDate(event, start, android) : overlaps(event, start, end)))
        .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.from - b.from)
        .map((event) => ({ title: event.title || 'No title', when: event.allDay ? 'All day' : hours(event, start, end) }))
      return { label: label(start), events }
    },
  }
}

const overlaps = ({ from, to }, start, end) => from < end && (to > start || from >= start)

function coversDate({ from, to }, day, android) {
  const date = android ? utcDate : localDate
  const lastMoment = new Date(Math.max(from, to - 1))
  return date(from) <= localDate(day) && localDate(day) <= date(lastMoment)
}

const two = (number) => String(number).padStart(2, '0')
const localDate = (at) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
const utcDate = (at) => at.toISOString().slice(0, 10)
const clock = (at) => `${two(at.getHours())}:${two(at.getMinutes())}`

const hours = ({ from, to }, start, end) => `${from < start ? 'Earlier' : clock(from)} to ${to > end ? 'later' : clock(to)}`

const label = (day) => day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
