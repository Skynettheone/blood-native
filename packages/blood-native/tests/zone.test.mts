import './hooks.mts'
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { FakeFabric } from './fake-native.mts'

const scope = globalThis as unknown as Record<string, unknown>
scope.nativeFabricUIManager ??= new FakeFabric()

const { Host } = await import('../src/host.ts')
const { Output } = await import('../src/wire.ts')
const { minutesAt, zoneChanges } = await import('../src/zone.ts')

const NOW = Date.UTC(2026, 11, 27, 12)
const DAY = 86_400_000

function live(t: TestContext, zone: string) {
  const before = process.env.TZ
  t.after(() => {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  })
  process.env.TZ = zone
}

for (const zone of ['Europe/Berlin', 'America/St_Johns', 'Africa/Casablanca', 'Australia/Lord_Howe', 'Pacific/Apia', 'Asia/Kolkata']) {
  test(`the changes of ${zone} give every hour its offset`, (t) => {
    live(t, zone)
    const changes = zoneChanges(NOW)
    let at = 0
    for (let time = changes[0].at; time < NOW + 730 * DAY; time += 3_600_000) {
      while (changes[at + 1]?.at <= time) at++
      if (changes[at].minutes !== minutesAt(time)) assert.fail(`${new Date(time).toISOString()} has ${minutesAt(time)}, not ${changes[at].minutes}`)
    }
  })
}

test('a change comes at the minute the clocks turn', (t) => {
  live(t, 'Europe/Berlin')
  const changes = zoneChanges(NOW)
  assert.ok(changes.some(({ at, minutes }) => at === Date.UTC(2026, 2, 29, 1) && minutes === 120))
  assert.ok(changes.some(({ at, minutes }) => at === Date.UTC(2026, 9, 25, 1) && minutes === 60))
  live(t, 'Asia/Kolkata')
  assert.equal(zoneChanges(NOW).length, 1)
  assert.equal(zoneChanges(0)[0].at, 0)
})

function hearing(t: TestContext, zone: string) {
  live(t, zone)
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const inputs: number[][] = []
  let broken = false
  const engine = {
    kind: 'wasm' as const,
    step(input: { words: Uint32Array; length: number }) {
      if (broken) throw new Error('broken')
      inputs.push([...input.words.slice(2, input.length)])
      return new Output(0)
    },
    save: () => null,
    load: () => true,
    close() {},
  }
  const device = { android: false, write() {}, watch() {}, unwatch() {} }
  const host = new Host(1, engine as never, device as never, (error: Error) => assert.equal(error.message, 'broken'))
  t.after(() => host.stop())
  host.start()
  const redraw = () => {
    host.redraw()
    return inputs.at(-1)!
  }
  const fail = () => {
    broken = true
    host.redraw()
    broken = false
  }
  return { first: inputs[0], redraw, fail }
}

test('three weeks of summer time in one autumn are not missed', (t) => {
  live(t, 'Africa/Cairo')
  const changes = zoneChanges(Date.UTC(2019, 0, 1))
  assert.ok(changes.some(({ at, minutes }) => at === Date.UTC(2010, 8, 9, 22) && minutes === 180))
  assert.ok(changes.some(({ at, minutes }) => at === Date.UTC(2010, 8, 30, 21) && minutes === 120))
})

test('the app hears its time zone once, and again after the phone moves', (t) => {
  const { first, redraw } = hearing(t, 'Asia/Kolkata')
  assert.deepEqual([first[0], first[1], first[2], first[4], first[5]], [330, 12, 1, 330, 1])
  assert.deepEqual(redraw(), [330, 8])
  process.env.TZ = 'America/New_York'
  const moved = redraw()
  assert.equal(moved[1], 12)
  assert.ok(moved[2] > 20)
  assert.equal(moved.length, 3 + moved[2] * 2 + 1)
  assert.equal(moved.at(-1), 8)
})

test('a zone with the same offset today brings its own changes', (t) => {
  const { redraw } = hearing(t, 'Europe/Berlin')
  t.mock.timers.setTime(NOW + 5_000)
  assert.deepEqual(redraw(), [60, 8])
  process.env.TZ = 'Africa/Algiers'
  t.mock.timers.setTime(NOW + 10_000)
  const moved = redraw()
  assert.deepEqual([moved[0], moved[1], moved[2], moved[4], moved[5]], [60, 12, 1, 60, 8])
  t.mock.timers.setTime(NOW + 15_000)
  assert.deepEqual(redraw(), [60, 8])
})

test('a zone that got lost in a failed step is sent again', (t) => {
  const { redraw, fail } = hearing(t, 'Asia/Kolkata')
  process.env.TZ = 'Africa/Algiers'
  fail()
  const next = redraw()
  assert.deepEqual([next[0], next[1], next[2], next[4], next[5]], [60, 12, 1, 60, 8])
  assert.deepEqual(redraw(), [60, 8])
})
