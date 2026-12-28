import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export type Os = 'ios' | 'android'
export type Sdk = Record<Os, string>

export interface Sent {
  view: string
  props: Record<string, unknown>
}

interface Declared {
  events: string[]
  props: Map<string, { type: string; optional: boolean }>
}

const kinds: Record<string, string[]> = {
  String: ['string'],
  Bool: ['boolean'],
  Boolean: ['boolean'],
  Double: ['number'],
  Color: ['number'],
  'android.graphics.Color': ['number'],
  ExpoColorScheme: ['string'],
  'Either<String, Double>': ['string', 'number'],
  ModifierArray: ['array'],
  ModifierList: ['array'],
}

export function readSdk(root: string): Sdk {
  return { ios: sources(join(root, 'ios'), '.swift'), android: sources(join(root, 'android/src/main'), '.kt') }
}

function sources(folder: string, ending: string): string {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith(ending))
  return withoutComments(files.sort().map((file) => readFileSync(join(folder, file), 'utf8')).join('\n'))
}

export function withoutComments(source: string): string {
  return source.replace(/"(?:\\.|[^"\\\n])*"|\/\*[\s\S]*?\*\/|\/\/.*/g, (text) => (text.startsWith('"') ? text : ''))
}

export function broken(os: Os, sdk: Sdk, sent: Sent[], omitted: [view: string, prop: string][]): string[] {
  const problems = new Set<string>()
  const read = os === 'ios' ? swift : kotlin
  for (const { view, props } of sent) {
    const report = (problem: string) => problems.add(`ExpoUI.${view} on ${os}: ${problem}`)
    const declared = read(sdk[os], view)
    if (!declared) {
      report('the SDK no longer registers this view')
      continue
    }
    for (const [name, value] of Object.entries(props)) {
      if (name.startsWith('on') && value === true) {
        if (!declared.events.includes(name)) report(`the SDK no longer declares the event ${name}`)
        continue
      }
      const prop = declared.props.get(name)
      const kind = Array.isArray(value) ? 'array' : typeof value
      if (!prop) report(`the SDK no longer declares the prop ${name}`)
      else if (!kinds[prop.type]?.includes(kind)) report(`the prop ${name} is ${prop.type} in the SDK, Blood sends ${kind}`)
    }
    for (const [name, prop] of declared.props) {
      if (!prop.optional && !(name in props)) report(`the SDK requires the prop ${name}, which Blood omits`)
    }
    for (const [, name] of omitted.filter(([owner]) => owner === view)) {
      if (!declared.props.has(name)) report(`the SDK no longer declares the prop ${name}`)
    }
  }
  return [...problems]
}

function swift(source: string, view: string): Declared | null {
  if (!new RegExp(`^\\s*(?:ExpoUIView|View)\\(${view}\\.self\\)`, 'm').test(source)) return null
  const body = enclosed(source, only(source, `struct ${view}\\s*:`), '{', '}')
  return swiftProps(source, only(body, 'var props\\s*:\\s*(\\w+)')[1])
}

function swiftProps(source: string, name: string): Declared {
  const head = only(source, `class ${name}\\s*:\\s*([\\w.]+)`)
  const body = enclosed(source, head, '{', '}')
  const declared: Declared = head[1] === 'ExpoSwiftUI.ViewProps' ? { events: [], props: new Map() } : swiftProps(source, head[1])
  for (const [line] of body.matchAll(/@Field\b.*$/gm)) {
    const field = /^@Field\s+(?:public\s+)?var\s+(\w+)\s*(?::\s*([^=]+?))?\s*(?:=\s*(.+?))?\s*$/.exec(line)
    if (!field) throw new Error(`Cannot read ${name}: ${line}`)
    const [, prop, type = /^(true|false)$/.test(field[3]) ? 'Bool' : 'unknown', fallback] = field
    declared.props.set(prop, { type: type.replace(/\?$/, ''), optional: type.endsWith('?') || fallback !== undefined })
  }
  declared.events.push(...[...body.matchAll(/^\s*(?:public\s+)?var\s+(\w+)\s*=\s*EventDispatcher\(/gm)].map((event) => event[1]))
  return declared
}

function kotlin(source: string, view: string): Declared | null {
  const typed = new RegExp(`ExpoUIView<(\\w+)>\\("${view}"\\)`).exec(source)
  const registered = typed ?? new RegExp(`View\\(${view}::class\\)`).exec(source)
  if (!registered) return null
  const block = enclosed(source, registered, '{', '}')
  const props = typed ? typed[1] : only(source, `class ${view}\\([^)]*\\)\\s*:\\s*ExpoComposeView<(\\w+)>`)[1]
  const listed = [...block.matchAll(/Events\(([^)]*)\)/g)].flatMap((call) => [...call[1].matchAll(/"(\w+)"/g)])
  const delegated = [...block.matchAll(/val\s+(\w+)\s+by\s+Event\b/g)]
  return { events: [...listed, ...delegated].map((event) => event[1]), props: kotlinProps(source, props) }
}

function kotlinProps(source: string, name: string): Declared['props'] {
  const body = enclosed(source, only(source, `data class ${name}(?=\\s*\\()`), '(', ')')
  const lines = body.split(/,(?=\s*(?:@\w+(?:\.\w+)*(?:\([^)]*\))?\s+)*(?:override\s+)?va[lr]\s)/)
  return new Map(lines.map((line) => {
    const field = /^\s*(?:@\w+(?:\.\w+)*(?:\([^)]*\))?\s+)*(?:override\s+)?val\s+(\w+)\s*:\s*([^=]+?)\s*(=[\s\S]*)?$/.exec(line)
    if (!field) throw new Error(`Cannot read ${name}: ${line.trim()}`)
    const [, prop, written, fallback] = field
    const type = written.replace(/^MutableState<(.*)>$/, '$1')
    return [prop, { type: type.replace(/\?$/, ''), optional: type.endsWith('?') || fallback !== undefined }]
  }))
}

function only(source: string, pattern: string): RegExpExecArray {
  const found = [...source.matchAll(new RegExp(pattern, 'g'))]
  if (found.length !== 1) throw new Error(`Cannot read the SDK: ${found.length} matches for ${pattern}`)
  return found[0]
}

function enclosed(source: string, head: RegExpExecArray, open: string, close: string): string {
  const code = source.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'/g, (text) => ' '.repeat(text.length))
  const start = code.indexOf(open, head.index + head[0].length)
  let depth = 0
  for (let at = start; start >= 0 && at < code.length; at++) {
    if (code[at] === open) depth++
    if (code[at] === close && --depth === 0) return source.slice(start + 1, at)
  }
  throw new Error(`Cannot read the SDK: no end after ${head[0]}`)
}
