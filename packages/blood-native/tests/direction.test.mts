import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fake, openExample } from './open.mts'

fake.rtl = true
const app = await openExample('examples/tour')
const { Phone } = await import('../src/phone.ts')
const { Services } = await import('../src/services.ts')
const { Writer } = await import('../src/wire.ts')
after(() => setTimeout(() => process.exit(), 300))

const arrow = () => app.node((node) => node.view === 'RNSVGPath' && /^M(4 12h16|20 12H4)/.test(node.props.d))?.props.d

test('the phone writes the direction React Native lays out with', (t) => {
  t.after(() => { fake.rtl = true })
  for (const rtl of [true, false]) {
    fake.rtl = rtl
    const input = new Writer()
    new Phone(new Services()).write(input)
    assert.equal(input.words[input.length - 1], rtl ? 1 : 0)
  }
})

test('an app on a phone that runs right to left reads it and turns its back arrow', async () => {
  await app.until(() => app.says('Explore demos'))
  await app.tap('Explore demos')
  await app.until(() => app.says('SCREENS'))
  await app.tap('SCREENS')
  await app.until(arrow)
  assert.equal(arrow(), 'M4 12h16M14 6l6 6-6 6')
})
