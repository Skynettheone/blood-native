import { requireOptionalNativeModule } from 'expo'
import { AccessibilityInfo, Appearance, BackHandler, Dimensions, I18nManager, Image, Keyboard, PixelRatio, Platform, UIManager } from 'react-native'
import type { Answer, Device, FoundView, Insets, Measured, Stop, Subscription } from './device'
import { rebuild } from './modules'
import type { Services } from './services'
import type { Writer } from './wire'

function advice(module: string): string {
  if (module.startsWith('ViewManagerAdapter_') || requireOptionalNativeModule(module)) return ''
  return ` ${rebuild}`
}

export interface Memory {
  measured?: Measured
  windowHeight?: number
}

function initialMetrics(): Measured | undefined {
  try {
    const { initialWindowMetrics } = require('react-native-safe-area-context')
    if (initialWindowMetrics?.insets) return initialWindowMetrics
  } catch {}
}

function fitsWindow(metrics: Measured): boolean {
  const { frame } = metrics
  return frame !== undefined && Math.abs(frame.width - Dimensions.get('window').width) <= 1
}

function firstMetrics({ measured, windowHeight }: Memory): Measured {
  if (measured && fitsWindow(measured) && windowHeight !== undefined && Math.abs(windowHeight - Dimensions.get('window').height) > 1) {
    return { insets: measured.insets }
  }
  const known = [measured, initialMetrics()].filter((metrics) => metrics !== undefined)
  return known.find(fitsWindow) ?? { insets: known[0]?.insets ?? { top: 0, right: 0, bottom: 0, left: 0 } }
}

export class Phone implements Device {
  readonly android = Platform.OS === 'android'
  private insets: Insets
  private keyboard = 0
  private calm = false
  private calmVersion = 0
  private frame: { width: number; height: number } | null
  private subscriptions: Subscription[] = []
  private readonly missing = new Set<string>()
  assets: Record<string, number> = {}

  constructor(
    private readonly services: Services,
    private readonly memory: Memory = {},
  ) {
    const { insets, frame } = firstMetrics(memory)
    this.insets = insets
    this.frame = frame ?? null
  }

  asset(name: string): unknown {
    const id = this.assets[name]
    if (id === undefined) {
      console.warn(`Blood Native: assets/${name} is not in this app.`)
      return []
    }
    return [Image.resolveAssetSource(id)]
  }

  view(name: string): FoundView | null {
    const [module, view] = name.split('.')
    const { expo } = globalThis as any
    if (expo?.getViewConfig?.(module, view)) {
      const full = view ? `${module}_${view}` : module
      const app = expo.__expo_app_identifier__
      const functions = requireOptionalNativeModule<any>(module)?.ViewPrototypes?.[full] ?? {}
      return { view: `ViewManagerAdapter_${full}${app ? `_${app}` : ''}`, functions }
    }
    if (!name.startsWith('ViewManagerAdapter_') && UIManager.hasViewManagerConfig(name)) return { view: name }
    if (!this.missing.has(name)) console.warn(`Blood Native: the view ${name} is not in this app.${advice(module)}`)
    this.missing.add(name)
    return null
  }

  object(json: string): unknown {
    try {
      const [module, kind, args] = JSON.parse(json)
      const Kind = requireOptionalNativeModule<any>(module)?.[kind]
      if (Kind) return new Kind(...args)
      console.warn(`Blood Native: ${module}.${kind} is not in this app.${advice(module)}`)
    } catch (error) {
      console.warn(`Blood Native: ${json} failed: ${(error as Error).message}`)
    }
    return null
  }

  call(module: string, method: string, json: string, answer: Answer): Stop | void {
    return this.services.call(module, method, json, answer)
  }

  listen(module: string, event: string, json: string, answer: Answer): Stop | void {
    return this.services.listen(module, event, json, answer)
  }

  onBack(run: () => void): Subscription {
    return BackHandler.addEventListener('hardwareBackPress', () => {
      run()
      return true
    })
  }

  measured(event: Measured): void {
    this.insets = event.insets
    if (!event.frame || event.frame.width <= 0) return
    this.frame = event.frame
    this.memory.windowHeight = Dimensions.get('window').height
    this.memory.measured = { insets: event.insets, frame: event.frame }
  }

  write(input: Writer): void {
    const window = Dimensions.get('window')
    const size = this.frame ?? window
    input.word(this.android ? 1 : 0)
    input.num(size.width)
    input.num(size.height)
    input.num(PixelRatio.get())
    input.num(window.fontScale ?? 1)
    input.word(Appearance.getColorScheme() === 'dark' ? 1 : 0)
    input.num(this.insets.top)
    input.num(this.insets.right)
    input.num(this.insets.bottom)
    input.num(this.insets.left)
    input.num(this.keyboard)
    input.word(this.calm ? 1 : 0)
    input.word(Number.parseInt(String(Platform.Version), 10) || 0)
    input.word(I18nManager.isRTL ? 1 : 0)
  }

  watch(changed: () => void): void {
    this.unwatch()
    const ios = Platform.OS === 'ios'
    this.subscriptions = [
      Dimensions.addEventListener('change', changed),
      Appearance.addChangeListener(changed),
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => {
        this.keyboard = event.endCoordinates.height
        changed()
      }),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
        this.keyboard = 0
        changed()
      }),
      AccessibilityInfo.addEventListener('reduceMotionChanged', (calm: boolean) => {
        this.calmVersion++
        this.calm = calm
        changed()
      }),
    ]
    const version = this.calmVersion
    AccessibilityInfo.isReduceMotionEnabled().then((calm: boolean) => {
      if (version !== this.calmVersion || calm === this.calm) return
      this.calm = calm
      changed()
    }, () => {})
  }

  unwatch(): void {
    this.calmVersion++
    for (const subscription of this.subscriptions) subscription.remove()
    this.subscriptions = []
  }
}
