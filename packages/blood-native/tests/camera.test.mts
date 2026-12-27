import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fake, openExample, wait } from './open.mts'
import { goTo } from './react-native.mts'

const { services } = await import('../src/index.ts')

type Permission = { granted: boolean; canAskAgain?: boolean }

const waiting: { method: string; answer: (permission: Permission) => void }[] = []
const ask = (method: string) => () => new Promise<Permission>((answer) => void waiting.push({ method, answer }))

services.add('ExpoCamera', {
  requestCameraPermissionsAsync: ask('request'),
  getCameraPermissionsAsync: ask('get'),
})

fake.views = ['ExpoCamera']
const blocked = { granted: false, canAskAgain: false }
const app = await openExample('examples/tour')
await app.until(() => app.says('Explore demos') || app.says('SPRINGS'))
if (app.says('Explore demos')) await app.tap('Explore demos')
await app.until(() => app.says('SPRINGS'))

const next = async (method: string) => {
  await app.until(() => waiting.length > 0)
  const request = waiting.shift()!
  assert.equal(request.method, method)
  return async (permission: Permission) => {
    request.answer(permission)
    await wait(20)
  }
}

const leaveAndReturn = async () => {
  goTo('background')
  await wait(5)
  goTo('active')
  await wait(5)
}

const back = async () => {
  fake.listeners.back.at(-1)!()
  await wait(20)
}

test('only the latest permission check updates the camera page', async () => {
  await app.tap('CAMERA')
  await (await next('request'))(blocked)
  assert.ok(app.says('Open Settings'))

  await leaveAndReturn()
  const stale = await next('get')
  await leaveAndReturn()
  const current = await next('get')
  await stale({ granted: true, canAskAgain: true })
  assert.ok(!app.says('Flip camera'))
  await current(blocked)
  assert.ok(app.says('Open Settings'))

  await leaveAndReturn()
  const early = await next('get')
  await leaveAndReturn()
  const latest = await next('get')
  await latest({ granted: true, canAskAgain: true })
  assert.ok(app.says('Flip camera'))
  await early(blocked)
  assert.ok(app.says('Flip camera'))
  assert.ok(!app.says('Open Settings'))
  assert.equal(waiting.length, 0)

  await back()
  assert.ok(!app.says('Flip camera'))
})

test('a reply that arrives after leaving the camera page is dropped', async () => {
  await app.tap('CAMERA')
  const early = await next('request')
  await back()
  const { steps } = app.stats()!
  await early({ granted: true, canAskAgain: true })
  assert.equal(app.stats()!.steps, steps)
  assert.ok(!app.says('Flip camera'))

  await app.tap('CAMERA')
  const abandoned = await next('request')
  await back()
  await app.tap('CAMERA')
  const latest = await next('request')
  await abandoned({ granted: true, canAskAgain: true })
  assert.ok(!app.says('Flip camera'))
  await latest(blocked)
  assert.ok(app.says('Open Settings'))
  assert.equal(waiting.length, 0)
})

const preview = () => app.node((node) => node.props.facing !== undefined)!
const scanned = async (event: object) => {
  app.fabric.send(preview(), 'topBarcodeScanned', event)
  await wait(20)
}
const code = { type: 'qr', data: 'made-up code', bounds: { origin: { x: 1, y: 2 }, size: { width: 3, height: 4 } } }
const scannerProps = () => Object.keys(preview().props).filter((key) => /barcode/i.test(key))

test('the camera preview listens for a code only when asked and delivers it once', async () => {
  await back()
  await app.tap('CAMERA')
  await (await next('request'))({ granted: true })
  assert.deepEqual(scannerProps(), [])
  await scanned(code)
  assert.ok(!app.says('made-up code'))

  await app.tap('Scan a code')
  assert.equal(preview().props.barcodeScannerEnabled, true)
  assert.deepEqual(preview().props.barcodeScannerSettings, { barcodeTypes: ['qr'] })
  assert.equal(preview().props.onBarcodeScanned, true)

  const { steps } = app.stats()!
  await scanned(code)
  await scanned(code)
  await scanned(code)
  assert.equal(app.stats()!.steps, steps + 1)
  assert.equal(app.texts().filter((text) => text === 'made-up code').length, 1)
  assert.equal(preview().props.barcodeScannerEnabled, false)
  assert.equal(preview().props.onBarcodeScanned, undefined)
})

test('leaving the camera page drops the scanner and an old code', async () => {
  await app.tap('Scan again')
  await back()
  assert.ok(!preview())

  await app.tap('CAMERA')
  await (await next('request'))({ granted: true })
  assert.deepEqual(scannerProps(), [])
  await app.tap('Scan a code')
  await leaveAndReturn()
  await (await next('get'))({ granted: true })
  assert.deepEqual(scannerProps(), [])
  assert.equal(preview().props.onBarcodeScanned, undefined)

  const { steps } = app.stats()!
  await scanned(code)
  assert.equal(app.stats()!.steps, steps)
  await app.tap('Scan a code')
  const listening = app.stats()!.steps
  await scanned(code)
  assert.equal(app.stats()!.steps, listening + 1)
  assert.ok(app.says('made-up code'))
})

test('a denied camera offers no scanner', async () => {
  await leaveAndReturn()
  await (await next('get'))(blocked)
  assert.ok(!preview())
  assert.ok(!app.says('Scan a code') && !app.says('Scan again'))
})
