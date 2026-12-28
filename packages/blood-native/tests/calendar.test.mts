import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { calendarModule } from '../../../examples/calendar/calendar.js'
import { repository } from '../tools/project.mjs'
import { openExample } from './open.mts'

process.env.TZ = 'America/New_York'

const { services } = await import('../src/index.ts')

interface Fixture {
  title: string | null
  startDate: string
  endDate: string
  allDay?: boolean
}

function fake(events: Fixture[], { android = false, granted = true } = {}) {
  const phone = { granted, asked: 0, read: 0 }
  const calendar = {
    async requestCalendarPermissionsAsync() {
      phone.asked++
      return { granted: phone.granted }
    },
    async getCalendarsAsync() {
      return [{ id: '1' }]
    },
    async getEventsAsync(_: string[], from: Date, to: Date) {
      assert.ok(phone.granted, 'read without access')
      phone.read++
      return events.filter((event) => android
        ? new Date(event.startDate) >= from && new Date(event.endDate) <= to
        : new Date(event.startDate) < to && new Date(event.endDate) > from)
    },
  }
  return { phone, calendar, android }
}

async function titles(events: Fixture[], zone: string, date: [number, number, number], android: boolean): Promise<string[]> {
  process.env.TZ = zone
  const [year, month, day] = date
  const module = calendarModule({ ...fake(events, { android }), now: () => new Date(year, month - 1, day, 12) })
  return (await module.day(0)).events.map((event: { title: string }) => event.title)
}

const timed = (title: string | null, startDate: string, endDate: string): Fixture => ({ title, startDate, endDate, allDay: false })
const allDay = (title: string, startDate: string, endDate: string): Fixture => ({ title, startDate, endDate, allDay: true })

test('the example asks when it opens, reads nothing while denied, then shows a day and an empty one', async () => {
  process.env.TZ = 'America/New_York'
  const { phone, calendar } = fake([
    timed('Standup', '2026-03-08T13:00:00.000Z', '2026-03-08T13:30:00.000Z'),
    allDay('Holiday', '2026-03-08T05:00:00.000Z', '2026-03-09T03:59:59.000Z'),
  ], { granted: false })
  services.add('calendar', calendarModule({ calendar, android: false, now: () => new Date(2026, 2, 8, 12) }))
  assert.equal(phone.asked, 0)
  const app = await openExample('examples/calendar')
  await app.until(() => app.says('Try again'))
  assert.deepEqual([phone.asked, phone.read], [1, 0])

  phone.granted = true
  await app.tap('Try again')
  await app.until(() => app.says('Standup'))
  assert.ok(app.says('Sunday, March 8, 2026') && app.says('Holiday') && app.says('All day') && app.says('09:00 to 09:30'))

  await app.tap('Next day')
  await app.until(() => app.says('No events on this day'))
  assert.ok(app.says('Monday, March 9, 2026') && !app.says('Standup'))
  assert.equal(phone.asked, 2)
  setTimeout(() => process.exit(), 300)
})

for (const android of [false, true]) {
  const system = android ? 'Android' : 'iOS'

  test(`${system}: the day of 23 hours ends at the next midnight`, async () => {
    const events = [
      timed('late', '2026-03-09T03:30:00.000Z', '2026-03-09T03:45:00.000Z'),
      timed('next morning', '2026-03-09T04:30:00.000Z', '2026-03-09T04:45:00.000Z'),
    ]
    assert.deepEqual(await titles(events, 'America/New_York', [2026, 3, 8], android), ['late'])
    assert.deepEqual(await titles(events, 'America/New_York', [2026, 3, 9], android), ['next morning'])
  })

  test(`${system}: the day of 25 hours keeps its last hour`, async () => {
    const events = [
      timed('late', '2026-11-02T04:30:00.000Z', '2026-11-02T04:45:00.000Z'),
      timed('next morning', '2026-11-02T05:30:00.000Z', '2026-11-02T05:45:00.000Z'),
    ]
    assert.deepEqual(await titles(events, 'America/New_York', [2026, 11, 1], android), ['late'])
    assert.deepEqual(await titles(events, 'America/New_York', [2026, 11, 2], android), ['next morning'])
  })

  test(`${system}: an event over midnight is on both days`, async () => {
    const events = [timed('night train', '2026-06-11T03:00:00.000Z', '2026-06-11T05:00:00.000Z')]
    assert.deepEqual(await titles(events, 'America/New_York', [2026, 6, 10], android), ['night train'])
    assert.deepEqual(await titles(events, 'America/New_York', [2026, 6, 11], android), ['night train'])
    assert.deepEqual(await titles(events, 'America/New_York', [2026, 6, 12], android), [])
  })
}

const stored = {
  Android: {
    'America/New_York': allDay('Holiday', '2026-06-10T00:00:00.000Z', '2026-06-11T00:00:00.000Z'),
    'Europe/Istanbul': allDay('Holiday', '2026-06-10T00:00:00.000Z', '2026-06-11T00:00:00.000Z'),
  },
  iOS: {
    'America/New_York': allDay('Holiday', '2026-06-10T04:00:00.000Z', '2026-06-11T03:59:59.000Z'),
    'Europe/Istanbul': allDay('Holiday', '2026-06-09T21:00:00.000Z', '2026-06-10T20:59:59.000Z'),
  },
}

for (const [system, zones] of Object.entries(stored)) {
  for (const [zone, event] of Object.entries(zones)) {
    test(`${system}, ${zone}: an all day event is on its own date only`, async () => {
      const android = system === 'Android'
      assert.deepEqual(await titles([event], zone, [2026, 6, 9], android), [])
      assert.deepEqual(await titles([event], zone, [2026, 6, 10], android), ['Holiday'])
      assert.deepEqual(await titles([event], zone, [2026, 6, 11], android), [])
    })
  }
}

test('all day events come first and a missing title has words', async () => {
  const events = [
    timed(null, '2026-06-09T20:00:00.000Z', '2026-06-09T22:00:00.000Z'),
    allDay('Holiday', '2026-06-09T21:00:00.000Z', '2026-06-10T20:59:59.000Z'),
  ]
  assert.deepEqual(await titles(events, 'Europe/Istanbul', [2026, 6, 10], false), ['Holiday', 'No title'])
})

test('the buttons move one day at a time when midnight passes with the example open', async () => {
  process.env.TZ = 'America/New_York'
  let clock = new Date(2026, 5, 10, 23, 59)
  const module = calendarModule({ ...fake([]), now: () => clock })
  assert.equal((await module.day(0)).label, 'Wednesday, June 10, 2026')
  clock = new Date(2026, 5, 11, 0, 1)
  assert.equal((await module.day(1)).label, 'Thursday, June 11, 2026')
  assert.equal((await module.day(-1)).label, 'Tuesday, June 9, 2026')
})

test('only the calendar example asks for calendar access', () => {
  const read = (path: string) => readFileSync(join(repository, path), 'utf8')
  for (const app of ['template', 'examples/tour']) {
    assert.doesNotMatch(read(join(app, 'package.json')), /expo-calendar/, app)
    assert.doesNotMatch(read(join(app, 'app.json')), /calendar/i, app)
  }
  assert.match(read('examples/calendar/app.json'), /expo-calendar/)
})
