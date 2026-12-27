import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { repository } from '../tools/project.mjs'
import { fake, openExample, wait } from './open.mts'

const root = mkdtempSync(join(tmpdir(), 'blood-native-action-'))
cpSync(join(repository, 'template/src/package.blood'), join(root, 'src/package.blood'))
writeFileSync(join(root, 'package.json'), '{ "name": "action" }')
writeFileSync(join(root, 'src/main.blood'), `namespace app

@derive(Eq, std.Json)
pub struct State {
    rows: Vec<u32> = [1, 2]
    said: str = "Nothing"
    off: bool = false
}

@derive(Eq)
pub enum Msg { Copy(u32), Share(u32), Turn, Off }

pub fn on(mut s: State, move msg: Msg, mut _: native.Cmds<Msg>) {
    match move msg {
        .Copy(row) => { s.said = "Copied $row" }
        .Share(row) => { s.said = "Shared $row" }
        .Turn => { s.rows = [2, 1] }
        .Off => { s.off = true }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    for row in s.rows {
        v.row("row$row", native.Style {}) { v =>
            v.label("Row $row")
            if !s.off {
                v.action("copy", "Copy", .Copy(row))
                v.action("share", "Share", .Share(row))
            }
        }
    }
    v.text("said", s.said, native.Style {})
    v.button("turn", "Turn", .Turn, native.Style {})
    v.button("off", "Off", .Off, native.Style {})
}
`)

const app = await openExample(root)

after(() => {
  rmSync(root, { recursive: true, force: true })
  setTimeout(() => process.exit(), 300)
})

for (const os of ['ios', 'android']) {
  test(`${os}: an action of a screen reader reaches the app with its row, and goes away`, async () => {
    fake.os = os
    fake.runnables.main({ rootTag: 1 })
    await wait(20)
    const row = (n: number) => app.node((node) => node.props.accessibilityLabel === `Row ${n}`)!
    const choose = (n: number, actionName: string) => app.fabric.send(row(n), 'topAccessibilityAction', { actionName })
    assert.deepEqual(row(1).props.accessibilityActions, [{ name: 'copy', label: 'Copy' }, { name: 'share', label: 'Share' }])
    assert.equal(row(1).props.onAccessibilityAction, true)
    choose(1, 'copy')
    assert.ok(app.says('Copied 1'))
    await app.tap('Turn')
    choose(1, 'share')
    assert.ok(app.says('Shared 1'))
    choose(2, 'copy')
    assert.ok(app.says('Copied 2'))
    await app.tap('Off')
    assert.deepEqual(row(1).props.accessibilityActions, [])
    assert.equal('onAccessibilityAction' in row(1).props, false)
    choose(1, 'share')
    assert.ok(app.says('Copied 2'))
  })
}
