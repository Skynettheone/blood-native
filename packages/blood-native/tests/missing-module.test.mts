import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fake, openExample, wait } from './open.mts'

const { services } = await import('../src/index.ts')

const rebuild = 'If it comes from a package, add the package and build the app again: a reload is not enough.'

test('the tour without its optional modules says what is missing and keeps working', async (t) => {
  const failed: string[] = []
  const call = services.call.bind(services)
  t.mock.method(services, 'call', (module: string, method: string, json: string, answer: Parameters<typeof call>[3]) =>
    call(module, method, json, (ok, status, body) => {
      if (status === 404) failed.push(body)
      answer(ok, status, body)
    }))
  const warned: string[] = []
  t.mock.method(console, 'warn', (words: string) => void warned.push(words))
  const app = await openExample('examples/tour')
  const back = async () => {
    fake.listeners.back.at(-1)!()
    await wait(20)
  }
  await app.until(() => app.says('Explore demos') || app.says('SPRINGS'))
  if (app.says('Explore demos')) await app.tap('Explore demos')
  await app.until(() => app.says('SPRINGS'))

  await app.tap('CAMERA')
  await app.until(() => app.says('This app was built without expo-camera. Add it and build the app again.'))
  assert.deepEqual(failed.filter((body) => body.startsWith('ExpoCamera.')), [`ExpoCamera.requestCameraPermissionsAsync is not in this app. ${rebuild}`])
  await back()

  for (let i = 0; i < 2; i++) {
    await app.tap('VIDEO')
    await app.until(() => app.says('This app was built without expo-video. Expo Go has it.'))
    await back()
  }
  assert.deepEqual(warned.filter((words) => words.includes('ExpoVideo')), [`Blood Native: the view ExpoVideo is not in this app. ${rebuild}`])

  await app.tap('LISTS')
  await app.until(() => app.says('ROW 5000'))
  setTimeout(() => process.exit(), 300)
})
