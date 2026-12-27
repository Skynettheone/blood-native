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

test('the app hears its time zone once, and again after the phone moves', (t) => {
  live(t, 'Asia/Kolkata')
  const inputs: number[][] = []
  const engine = {
    kind: 'wasm' as const,
    step(input: { words: Uint32Array; length: number }) {
      inputs.push([...input.words.slice(2, input.length)])
      return new Output(0)
    },
    save: () => null,
    load: () => true,
    close() {},
  }
  const device = { android: false, write() {}, watch() {}, unwatch() {} }
  const host = new Host(1, engine as never, device as never, (error: Error) => { throw error })
  host.start()
  host.redraw()
  process.env.TZ = 'America/New_York'
  host.redraw()
  host.stop()
  const [first, second, third] = inputs
  assert.equal(first[0], 330)
  assert.deepEqual([first[1], first[2], first[3], first[5]], [1, 12, 1, 330])
  assert.deepEqual(second, [330, 8])
  assert.deepEqual([third[1], third[2]], [8, 12])
  assert.ok(third[3] > 20)
})
