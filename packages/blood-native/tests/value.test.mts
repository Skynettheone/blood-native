import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { repository } from '../tools/project.mjs'
import { fake, openExample, wait } from './open.mts'

const { DomFabric } = await import('../web/dom.ts')

const root = mkdtempSync(join(tmpdir(), 'blood-native-value-'))
cpSync(join(repository, 'template/src/package.blood'), join(root, 'src/package.blood'))
writeFileSync(join(root, 'package.json'), '{ "name": "value" }')
writeFileSync(join(root, 'src/main.blood'), `namespace app

@derive(Eq, std.Json)
pub struct State {
    volume: i64 = 0
    muted: bool = false
}

@derive(Eq)
pub enum Msg { Louder, Mute }

pub fn on(mut s: State, move msg: Msg, mut _: native.Cmds<Msg>) {
    match move msg {
        .Louder => { s.volume += 30 }
        .Mute => { s.muted = true }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    v.row("volume", native.Style {}) { v =>
        v.label("Volume")
        if !s.muted { v.value(native.Value { now: s.volume, min: -10, text: "\${s.volume} percent" }) }
    }
    v.row("wide", native.Style {}) { v =>
        v.label("Wide")
        v.value(native.Value { now: 0, min: std.i64.MIN, max: std.i64.MAX })
    }
    v.row("narrow", native.Style {}) { v =>
        v.label("Narrow")
        v.value(native.Value { now: 1152921504606846977, min: 1152921504606846976, max: 1152921504606846977 })
    }
    v.button("louder", "Louder", .Louder, native.Style {})
    v.button("mute", "Mute", .Mute, native.Style {})
}
`)

const app = await openExample(root)

after(() => {
  rmSync(root, { recursive: true, force: true })
  setTimeout(() => process.exit(), 300)
})

for (const [os, range, zero] of [['ios', { min: 0, max: 110 }, 10], ['android', { min: -10, max: 100 }, 0]] as const) {
  test(`a value reaches the view, changes and goes away on ${os}`, async () => {
    fake.os = os
    fake.runnables.main({ rootTag: 1 })
    await wait(20)
    const rangeOf = (label: string) => app.node(node => node.props.accessibilityLabel === label)!.props.accessibilityValue
    assert.deepEqual(rangeOf('Wide'), { min: 0, max: 2147483647, now: 1073741824 })
    assert.deepEqual(rangeOf('Narrow'), { min: 0, max: 1, now: 1 })
    const volume = () => app.node((node) => node.props.accessibilityLabel === 'Volume')!.props
    assert.deepEqual(volume().accessibilityValue, { ...range, now: zero, text: '0 percent' })
    await app.tap('Louder')
    assert.deepEqual(volume().accessibilityValue, { ...range, now: zero + 30, text: '30 percent' })
    await app.tap('Mute')
    assert.equal('accessibilityValue' in volume(), false)
  })
}

test('a value is written for a screen reader in the browser, and goes away again', (t) => {
  class Element {
    children: Element[] = []
    style = {}
    attrs = new Map<string, string>()
    setAttribute(name: string, value: string) { this.attrs.set(name, value) }
    removeAttribute(name: string) { this.attrs.delete(name) }
    insertBefore(child: Element) { this.children.push(child) }
    get firstElementChild() { return this.children[0] }
    addEventListener() {}
  }
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: () => new Element() }, addEventListener: () => {} })
  const page = new Element()
  const dom = new DomFabric(page as unknown as HTMLElement, { top: 0, bottom: 0 })
  let volume = dom.createNode(2, 'View', 1, { accessibilityValue: { min: 0, max: 100, now: 0, text: 'Silent' } }, {})
  dom.completeRoot(1, [volume])
  const { attrs } = page.firstElementChild
  const said = () => Object.fromEntries([...attrs].filter(([name]) => name.startsWith('aria-value')))
  assert.deepEqual(said(), { 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', 'aria-valuetext': 'Silent' })
  volume = dom.cloneNodeWithNewProps(volume, { accessibilityValue: { min: -10, max: 50, now: 30 } })
  dom.completeRoot(1, [volume])
  assert.deepEqual(said(), { 'aria-valuemin': '-10', 'aria-valuemax': '50', 'aria-valuenow': '30' })
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(volume, { accessibilityValue: null })])
  assert.deepEqual(said(), {})
})
