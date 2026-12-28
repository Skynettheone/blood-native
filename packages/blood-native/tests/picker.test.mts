import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { buildScript } from '../tools/compile.mjs'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import { broken, readSdk, withoutComments, type Os, type Sdk } from './expo-contract.mts'
import type { FakeNode } from './fake-native.mts'
import { fake, openExample, wait } from './open.mts'

const APP = `namespace app

@derive(Eq, std.Json)
pub struct State {
    choice: str = "A"
    picks: u32 = 0
}

@derive(Eq)
pub enum Msg { Pick(str) }

@derive(std.Json)
priv struct Selection { selection: str }

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Pick(choice) => {
            s.choice = move choice
            s.picks += 1
        }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    v.col("page", native.Style { flex: 1.0 }) { v =>
        let picks = s.picks
        v.text("picks", "picks $picks", native.Style {})
        v.native("host", "ExpoUI.HostView", "{\\"colorScheme\\":\\"dark\\"}", native.Style {}) { v =>
            v.prop_color("seedColor", native.rgb(0xC4122F))
            if v.env.platform is .Android { row(s, mut v) } else { menu(s, mut v) }
        }
    }
}

priv fn menu(s: State, mut v: native.View<Msg>) {
    let choice = native.quoted(s.choice)
    v.native("picker", "ExpoUI.PickerView", "{\\"label\\":\\"Letter\\",\\"selection\\":$choice,\\"modifiers\\":[{\\"$$type\\":\\"pickerStyle\\",\\"style\\":\\"menu\\"}]}", native.Style {}) { v =>
        v.on_event("onSelectionChange") { move e =>
            let picked = std.json.decode<Selection>(e.body) catch { _ => return .Pick("unreadable") }
            .Pick(picked.selection)
        }
        v.native("content", "ExpoUI.SlotView", "{\\"name\\":\\"content\\"}", native.Style {}) { v =>
            for item in ["A", "B"] {
                v.native(item, "ExpoUI.TextView", "{\\"text\\":\\"$item\\",\\"modifiers\\":[{\\"$$type\\":\\"tag\\",\\"tag\\":\\"$item\\"}]}", native.Style {}) { v => }
            }
        }
    }
}

priv fn row(s: State, mut v: native.View<Msg>) {
    v.native("picker", "ExpoUI.SingleChoiceSegmentedButtonRowView", "{}", native.Style {}) { v =>
        for item in ["A", "B"] {
            let selected = if s.choice == item { "true" } else { "false" }
            v.native(item, "ExpoUI.SegmentedButtonView", "{\\"selected\\":$selected}", native.Style {}) { v =>
                v.on_event("onButtonPressed") { move _ => .Pick(item.clone()) }
                v.native("label", "ExpoUI.SlotView", "{\\"slotName\\":\\"label\\"}", native.Style {}) { v =>
                    v.native("text", "ExpoUI.TextView", "{\\"text\\":\\"$item\\"}", native.Style {}) { v => }
                }
            }
        }
    }
}
`

const app = await openExample('template')

const root = mkdtempSync(join(tmpdir(), 'blood-native-picker-'))

before(async () => {
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  writeFileSync(join(root, 'src/main.blood'), APP)
  const project = openProject(root)
  const { hash } = syncProject(project)
  await buildScript(project, { hash })
  Object.assign(globalThis, { expo: { modules: {}, getViewConfig: () => ({}) } })
  app.reload(readFileSync(join(project.work, 'app.js'), 'utf8'))
})

after(() => {
  rmSync(root, { recursive: true, force: true })
  setTimeout(() => process.exit(), 300)
})

const sdk = readSdk(join(repository, 'node_modules/@expo/ui'))
const omitted: [string, string][] = [['PickerView', 'systemImage'], ['SegmentedButtonView', 'enabled']]
const prefix = 'ViewManagerAdapter_ExpoUI_'
const nameOf = (node: FakeNode) => node.view.slice(prefix.length)

async function start(os: Os) {
  fake.os = os
  fake.runnables.main({ rootTag: 1 })
  await wait(20)
}

function expoViews(): FakeNode[] {
  const found: FakeNode[] = []
  app.node((node: FakeNode) => void (node.view.startsWith(prefix) && found.push(node)))
  return found
}

const all = (view: string) => expoViews().filter((node) => nameOf(node) === view)
const sent = () => expoViews().map((node) => ({ view: nameOf(node), props: node.props }))

function changed(os: Os, from: string | RegExp, to: string): Sdk {
  const source = withoutComments(sdk[os].replace(from, to))
  assert.notEqual(source, sdk[os], `the SDK has no ${from} to change`)
  return { ...sdk, [os]: source }
}

test('on iOS the SDK declares what Blood sends, and one native change reaches Blood once', async () => {
  await start('ios')
  assert.deepEqual(broken('ios', sdk, sent(), omitted), [])
  assert.match(sdk.ios, /payload = \["selection": stringValue\]/, 'ExpoUI.PickerView on ios: onSelectionChange no longer sends selection')
  const [picker] = all('PickerView')
  assert.equal(picker.props.selection, 'A')
  assert.equal('systemImage' in picker.props, false)

  app.fabric.send(picker, 'topSelectionChange', { selection: 'B' })
  await wait(20)
  assert.ok(app.says('picks 1'))
  assert.equal(all('PickerView')[0].props.selection, 'B')
})

test('on Android the SDK declares what Blood sends, and one native press reaches Blood once', async () => {
  await start('android')
  assert.deepEqual(broken('android', sdk, sent(), omitted), [])
  const selected = () => all('SegmentedButtonView').map((button) => button.props.selected)
  assert.deepEqual(selected(), [true, false])
  assert.equal('enabled' in all('SegmentedButtonView')[1].props, false)

  app.fabric.send(all('SegmentedButtonView')[1], 'topButtonPressed')
  await wait(20)
  assert.ok(app.says('picks 1'))
  assert.deepEqual(selected(), [false, true])
})

test('a changed iOS contract names the view and the prop', async () => {
  await start('ios')
  const problems = (from: string | RegExp, to: string) => broken('ios', changed('ios', from, to), sent(), omitted)
  const inProps = (declaration: string) => new RegExp(`(?<=class PickerProps\\b[^}]*)${declaration}`)
  const picker = 'ExpoUI.PickerView on ios:'
  assert.deepEqual(problems(inProps('var selection:'), 'var value:'), [`${picker} the SDK no longer declares the prop selection`])
  assert.deepEqual(problems(inProps('var systemImage:'), 'var icon:'), [`${picker} the SDK no longer declares the prop systemImage`])
  assert.deepEqual(problems(inProps('var label: String\\?'), 'var label: Double?'), [`${picker} the prop label is Double in the SDK, Blood sends string`])
  assert.deepEqual(problems(inProps('var systemImage: String\\?'), 'var systemImage: String'), [`${picker} the SDK requires the prop systemImage, which Blood omits`])
  assert.deepEqual(problems(inProps('var systemImage: String\\?'), 'var note: String = "}"\n  @Field var systemImage: String'), [`${picker} the SDK requires the prop systemImage, which Blood omits`])
  assert.deepEqual(problems(inProps('var onSelectionChange = EventDispatcher\\(\\)'), ''), [`${picker} the SDK no longer declares the event onSelectionChange`])
  for (const leftover of ['let unused = 0 // var onSelectionChange = EventDispatcher()', 'let note = "var onSelectionChange = EventDispatcher("']) {
    assert.deepEqual(problems(inProps('var onSelectionChange = EventDispatcher\\(\\)'), leftover), [`${picker} the SDK no longer declares the event onSelectionChange`])
  }
  assert.deepEqual(problems('ExpoUIView(PickerView.self)', ''), [`${picker} the SDK no longer registers this view`])
  assert.throws(() => problems('class PickerProps', 'class MenuProps'), /0 matches for class PickerProps/)
})

test('a changed Android contract names the view and the prop', async () => {
  await start('android')
  const problems = (from: string | RegExp, to: string) => broken('android', changed('android', from, to), sent(), omitted)
  const button = 'ExpoUI.SegmentedButtonView on android:'
  assert.deepEqual(problems('val selected: Boolean = false,\n  val checked', 'val active: Boolean = false,\n  val checked'), [`${button} the SDK no longer declares the prop selected`])
  assert.deepEqual(problems(/val enabled(?=: Boolean = true,\s+val colors: SegmentedButtonColors)/, 'val disabled'), [`${button} the SDK no longer declares the prop enabled`])
  assert.deepEqual(problems(/val enabled: Boolean = true(?=,\s+val colors: SegmentedButtonColors)/, 'val note: String = ")",\n  val enabled: Boolean'), [`${button} the SDK requires the prop enabled, which Blood omits`])
  for (const before of ['@Suppress("unused")', '@kotlin.Suppress("unused")', "val marker: Int = ')'.code,"]) {
    assert.deepEqual(problems('val selected: Boolean = false,\n  val checked', 'val selected: Boolean = false,\n  ' + before + ' val required: String,\n  val checked'), [`${button} the SDK requires the prop required, which Blood omits`])
  }
  assert.deepEqual(problems(/(?<=<SegmentedButtonProps>\("SegmentedButtonView"\) \{\s+)val onButtonPressed by Event<Unit>\(\)/, ''), [`${button} the SDK no longer declares the event onButtonPressed`])
  assert.deepEqual(problems('("SegmentedButtonView")', '("ToggleView")'), [`${button} the SDK no longer registers this view`])
  assert.throws(() => problems('data class SegmentedButtonProps', 'data class ButtonishProps'), /0 matches for data class SegmentedButtonProps/)
})
