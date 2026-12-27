import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import type { FakeNode } from './fake-native.mts'
import { fake, openExample } from './open.mts'
import { Phone } from './phone.mts'

const { CompiledEngine } = await import('../src/engine.ts')

after(() => setTimeout(() => process.exit(), 300))

const words = (node: FakeNode): string => (node.view === 'RawText' ? node.props.text : node.children.map(words).join(''))

const height = (row: FakeNode): number => 30 + ((Number(words(row)) * 37) % 180)

const app = await openExample('packages/blood-native/tests/chat')
const list = () => app.node((node) => node.view === 'ScrollView')!

for (const os of ['ios', 'android']) {
  for (const kind of ['feed', 'list']) {
    const open = async (reload = () => app.reload()) => {
      fake.os = os
      app.fabric.height = height
      fake.runnables.main({ rootTag: 1 })
      if (kind === 'list') await app.tap('Even')
      const phone = new Phone(app.fabric, list, os)
      await app.tap('Load')
      phone.rest()
      await app.tap('Middle')
      phone.rest()
      phone.scroll(-7, 10)
      phone.rest()
      const seen = place(phone)
      phone.reload(reload)
      return { seen, phone }
    }

    test(`${os}: a ${kind} keeps its first row and offset in a reload`, async () => {
      const { phone, seen } = await open()
      phone.rest()
      assert.notEqual(seen.row, '0')
      assert.deepEqual(place(phone), seen)
      assert.equal(app.stats()?.reload, 'restored')
      assert.ok(app.says('"two"\nlines'))
      phone.scroll(-40, 60)
    })

    if (kind === 'feed') {
      test(`${os}: a feed keeps its first row when the row turns out shorter`, async () => {
        const { phone, seen } = await open(() => {
          app.fabric.height = () => 30
          app.reload()
        })
        phone.rest()
        assert.ok(seen.y < -30)
        assert.deepEqual(place(phone), { row: seen.row, y: -29 })
      })
    }

    test(`${os}: a ${kind} keeps its place over a compile error`, async () => {
      const { phone, seen } = await open(() => {
        app.breakWith('src/main.blood:3:1 nothing here is called foo')
        assert.ok(app.texts().some((text) => text.includes('nothing here is called foo')))
        app.reload()
      })
      phone.rest()
      assert.deepEqual(place(phone), seen)
    })

    for (const [name, outcome, change] of [
      ['an incompatible state', 'incompatible', (saved: string) => saved.replace('"count":10000', '"count":"many"')],
      ['a snapshot without places', 'restored', (saved: string) => saved.slice(saved.indexOf('\n') + 1)],
      ['damaged places', 'restored', (saved: string) => `[{"id":${saved.slice(saved.indexOf('\n'))}`],
    ] as const) {
      test(`${os}: a ${kind} opens at the top after ${name}`, async (t) => {
        const { load } = CompiledEngine.prototype
        t.after(() => { CompiledEngine.prototype.load = load })
        const { phone } = await open(() => {
          CompiledEngine.prototype.load = function (saved) {
            assert.notEqual(change(saved), saved)
            return load.call(this, change(saved))
          }
          app.reload()
        })
        phone.rest()
        assert.equal(app.stats()?.reload, outcome)
        assert.equal(app.says('"two"\nlines'), outcome === 'restored')
        assert.equal(phone.offset, 0)
      })
    }

    if (os === 'android') {
      test(`${os}: a finger wins over the return of a ${kind}`, async () => {
        const { phone } = await open()
        app.fabric.send(list(), 'topScrollBeginDrag', {})
        phone.scroll(3, 30)
        assert.equal(phone.offset, 90)
      })
    }

    test(`${os}: a cold start of a ${kind} opens at the top`, async () => {
      const { phone } = await open()
      phone.reload(() => fake.runnables.main({ rootTag: 1 }))
      phone.rest()
      assert.equal(phone.offset, 0)
    })
  }
}

function place(phone: Phone): { row: string; y: number } {
  const row = phone.top!
  return { row: words(row.node), y: Math.round(row.top - phone.offset) }
}
