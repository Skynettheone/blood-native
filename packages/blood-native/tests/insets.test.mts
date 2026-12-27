import assert from 'node:assert/strict'
import { after, test, type TestContext } from 'node:test'
import { fake, openExample, wait } from './open.mts'

const { Phone } = await import('../src/phone.ts')
const { Services } = await import('../src/services.ts')
const { Writer } = await import('../src/wire.ts')

const app = await openExample('template')
after(() => setTimeout(() => process.exit(), 300))

const portrait = { insets: { top: 59, right: 0, bottom: 34, left: 0 }, frame: { x: 0, y: 0, width: 393, height: 852 } }
const landscape = { insets: { top: 0, right: 59, bottom: 21, left: 59 }, frame: { x: 0, y: 0, width: 852, height: 393 } }
const none = { top: 0, right: 0, bottom: 0, left: 0 }

function turn(t: TestContext, width: number, height: number) {
  const before = { width: fake.width, height: fake.height }
  Object.assign(fake, { width, height })
  t.after(() => void Object.assign(fake, before))
}

function knows(t: TestContext, initialWindowMetrics: object | null) {
  const before = globalThis.require
  globalThis.require = (() => ({ initialWindowMetrics })) as unknown as NodeJS.Require
  t.after(() => void (globalThis.require = before))
}

function drawn(phone: InstanceType<typeof Phone>) {
  const input = new Writer()
  phone.write(input)
  const [, width, height, , , , top, right, bottom, left] = new Float32Array(input.words.slice(3, input.length).buffer)
  return { width, height, insets: { top, right, bottom, left } }
}

const first = (memory = {}) => drawn(new Phone(new Services(), memory))

test('the first frame with known metrics is the same as the second', (t) => {
  knows(t, portrait)
  const phone = new Phone(new Services())
  const before = drawn(phone)
  phone.measured(portrait)
  assert.deepEqual(drawn(phone), before)
})

test('a phone made after a rotation starts with the last measurement', (t) => {
  knows(t, portrait)
  const memory = {}
  const old = new Phone(new Services(), memory)
  turn(t, 852, 393)
  old.measured(landscape)
  assert.deepEqual(first(memory), { width: 852, height: 393, insets: landscape.insets })
})

test('a phone turned back before the mount starts with the initial metrics', (t) => {
  knows(t, portrait)
  assert.deepEqual(first({ measured: landscape }), { width: 393, height: 852, insets: portrait.insets })
})

test('metrics of another window give the newest edges and the size of this window', (t) => {
  knows(t, portrait)
  turn(t, 600, 800)
  assert.deepEqual(first(), { width: 600, height: 800, insets: portrait.insets })
  assert.deepEqual(first({ measured: landscape }), { width: 600, height: 800, insets: landscape.insets })
})

test('a width that differs by a fraction of a point still fits', (t) => {
  knows(t, { insets: portrait.insets, frame: { width: 392.7, height: 800 } })
  assert.equal(first().height, 800)
})

test('initial metrics without a frame give their edges, as before', (t) => {
  knows(t, { insets: portrait.insets })
  assert.deepEqual(first(), { width: 393, height: 852, insets: portrait.insets })
})

test('an app without initial metrics starts with no edges', (t) => {
  knows(t, null)
  assert.deepEqual(first(), { width: 393, height: 852, insets: none })
  assert.deepEqual(first({ measured: portrait }), { width: 393, height: 852, insets: portrait.insets })
})

test('a measurement without a size is not remembered', (t) => {
  knows(t, null)
  const memory = {}
  new Phone(new Services(), memory).measured({ insets: portrait.insets, frame: { width: 0, height: 0 } })
  assert.deepEqual(first(memory), { width: 393, height: 852, insets: none })
})

test('a root mounted again after a rotation draws the new edges at once, and an old measurement changes nothing', async (t) => {
  const root = () => app.node((node) => node.view === 'RNCSafeAreaProvider')!
  const old = root()
  const held = old.handle.deref()
  turn(t, 852, 393)
  app.fabric.send(old, 'topInsetsChange', landscape)
  await wait(20)

  fake.runnables.main({ rootTag: 1 })
  await wait(20)
  const drawnFirst = app.fabric.sketch()
  assert.ok(drawnFirst.includes('"paddingBottom":45'), drawnFirst)

  app.fabric.send(old, 'topInsetsChange', portrait)
  await wait(20)
  assert.equal(app.fabric.sketch(), drawnFirst)
  app.fabric.send(root(), 'topInsetsChange', landscape)
  await wait(20)
  assert.equal(app.fabric.sketch(), drawnFirst)

  const current = root()
  app.breakWith('src/main.blood:3:1 nothing here is called foo')
  await wait(20)
  app.fabric.send(current, 'topInsetsChange', portrait)
  app.reload()
  fake.runnables.main({ rootTag: 1 })
  await wait(20)
  assert.ok(app.fabric.sketch().includes('"paddingBottom":45'))
  assert.ok(held)
})

test('a height-only resize drops the old frame and keeps the measured edges', (t) => {
  knows(t, portrait)
  const memory = {}
  new Phone(new Services(), memory).measured(portrait)
  turn(t, 393, 600)
  assert.deepEqual(first(memory), { width: 393, height: 600, insets: portrait.insets })
})
