const ios = process.argv.includes("--ios")
import { chromium, webkit, devices } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'

const clientRoot = new URL('../../client/', import.meta.url)
const requireClient = createRequire(new URL('package.json', clientRoot))
const vite = await import(pathToFileURL(requireClient.resolve('vite')))
const password = randomUUID()
Object.assign(process.env, {
  NODE_ENV: 'test',
  EMAIL_MODE: 'restricted',
  OTP_TEST_EMAIL: 'iit2024999@iiita.ac.in',
  SMTP_PASS: '',
  EMAIL_DOMAIN: '',
  OTP_SECRET: randomUUID(),
  JWT_SECRET: randomUUID(),
  CLIENT_URL: 'http://localhost:5184',
  VITE_SOCKET_URL: 'http://localhost:5014',
  VITE_API_URL: 'http://localhost:5014',
})
const { default: app } = await import('../app.js')
const { attachRealtime } = await import('../services/realtime.js')
const { default: User } = await import('../models/User.js')
const { default: Pass } = await import('../models/Outpass.js')
const ui = await vite.createServer({
  root: fileURLToPath(clientRoot),
  envFile: false,
  server: { port: 5184, strictPort: true },
})
const api = createServer(app),
  hub = attachRealtime(api, app)
const db = 'campuspass_test_' + randomUUID()
const errors = []
let browser, code
// Capture only this test process's synthetic development code in memory.
const info = console.info
console.info = (...args) => {
  if (args[0] === 'Development OTP') code = args.at(-1)
  else info(...args)
}
try {
  await mongoose.connect('mongodb://127.0.0.1:27017/' + db)
  await Promise.all(
    mongoose.modelNames().map((name) => mongoose.model(name).init()),
  )
  api.listen(5014, '127.0.0.1')
  await once(api, 'listening')
  await ui.listen()
  browser = ios ? await webkit.launch() : await chromium.launch({ channel: 'chrome', headless: true })
  async function login(role) {
    const email =
      role === 'student' ? 'iib2024001@iiita.ac.in' : role + '@example.test'
    if (role !== 'student')
      await User.create({
        role,
        name: role,
        email,
        passwordHash: await bcrypt.hash(password, 4),
        isEmailVerified: true,
        employeeId: role,
        assignedHostels: role === 'warden' ? ['GH1'] : [],
      })
    const p = await browser.newPage({
      ...devices[ios ? 'iPhone 13' : 'Pixel 5'],
      viewport: { width: role === 'warden' ? 1280 : 390, height: 850 },
    })
    p.setDefaultTimeout(9000)
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('dialog', (d) => d.accept())
    if (role === 'student') {
      await p.goto(process.env.CLIENT_URL + '/register')
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
      for (const [key, value] of Object.entries({
        name: 'Test Student',
        enrollmentNumber: 'iib2024001',

        roomNumber: '101',
        password,
        confirmPassword: password,
      }))
        await p.locator('[name=' + key + ']').fill(value)
      const hostel = p.locator('select[name=hostel]')
      assert.equal(await hostel.inputValue(), '')
      assert.deepEqual(await hostel.locator('optgroup option').allTextContents(), [
        'BH1', 'BH2', 'BH3', 'BH4', 'BH5', 'GH1', 'GH2', 'GH3',
      ])
      await hostel.selectOption('GH1')
      assert.equal(await p.locator('[name=email]').inputValue(), email)
      assert.equal(await p.locator('[name=email]').isEditable(), false)
      await p.getByText('Branch · IT-BI').waitFor()
      await p.getByText('Create account', { exact: true }).click()
      await p.getByText(/backend terminal/).waitFor()
      await p.locator('[name=code]').fill(code)
      await p.getByText('Continue', { exact: true }).click()
      await p.getByText(/Registration complete/).waitFor()
    } else await p.goto(process.env.CLIENT_URL + '/login')
    await p.locator('input[value="' + role + '"]').check()
    await p.locator('[name=email]').fill(email)
    await p.locator('[name=password]').fill(password)
    await p.getByRole('button', { name: 'Sign in' }).click()
    if (role !== 'guard') await p.getByText('Live', { exact: true }).waitFor()
    return p
  }
  const [s, w, g] = await Promise.all(['student', 'warden', 'guard'].map(login))
  await s.getByText('New outpass').click()
  assert.match(await s.getByLabel('Departure').inputValue(), /T18:00$/)
  assert.match(await s.getByLabel('Expected return').inputValue(), /T22:30$/)
  const future = (hours) => {
    const d = new Date(Date.now() + hours * 3600000)
    return new Date(+d + 330 * 60000)
      .toISOString()
      .slice(0, 16)
  }
  await s.getByLabel('Departure').fill(future(1))
  await s.getByLabel('Expected return').fill(future(2))
  await s.getByLabel('Purpose').fill('Family visit')
  await s.getByLabel('Destination address').fill('Town')
  await s.getByText('Submit application').click()
  await s.locator('span.pending').waitFor()
  await w.getByLabel('Notifications, 1 unread').waitFor()
  await w.locator('td a').click()
  // Advance only the synthetic trip into its exit window.
  await Pass.updateOne(
    { status: 'pending' },
    { $set: { departureDate: new Date(Date.now() - 60000) } },
  )
  await w.getByRole('button', { name: 'Approve' }).click()
  await s.getByLabel('Notifications, 1 unread').click()
  await s.getByText('Mark as read', { exact: true }).click()
  await s.getByText('0 unread', { exact: true }).waitFor()
  await s.getByText('Close', { exact: true }).click()
  console.log('Submission, approval and read passed')
  for (const purpose of ['exit', 'entry']) {
    await s.getByText('Generate ' + purpose + ' QR').click()
    const token = await s.locator('.ticket code').textContent()
    if (purpose === 'exit' && ios) {
      const src = await s.locator('.ticket img').getAttribute('src')
      await g.locator('input[type=file]').setInputFiles({
        name:'pass.png', mimeType:'image/png', buffer:Buffer.from(src.split(',')[1],'base64')
      })
    } else if (purpose === 'exit') {
      const image = await s.locator('.ticket img').getAttribute('src')
      // Simulate a webcam with the actual generated QR image.
      await g.evaluate((src) => {
        navigator.mediaDevices.getUserMedia = async () => {
          const img = new Image()
          img.src = src
          await img.decode()
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 300
          const stream = canvas.captureStream(10)
          canvas.getContext('2d').drawImage(img, 0, 0)
          return stream
        }
      }, image)
      await g.getByText('Scan with camera').click()
    } else {
      await g.getByLabel('Manual token').fill(token)
      await g.getByText('Check token').click()
    }
    await g.getByText('Confirm ' + purpose).click()
    await g.getByText(new RegExp(purpose + ' recorded')).waitFor()
    if (purpose === 'exit') {
      await g.getByLabel('Manual token').fill(token)
      await g.getByText('Check token').click()
      await g.getByText('Token already used.', { exact: true }).waitFor()
    }
  }
  await s.getByText('Return recorded', { exact: true }).waitFor()
  await w.getByLabel('Notifications, 3 unread').click()
  await w.getByText('Mark all as read').click()
  await w.getByText('0 unread', { exact: true }).waitFor()
  await s.getByLabel('Notifications, 2 unread').waitFor()
  console.log('Live gate movements and mark-all passed')
  for (const socket of hub.sockets.sockets.values())
    if (socket.data.role === 'student') socket.conn.close()
  await s.getByText('Reconnecting', { exact: true }).waitFor()
  await s.getByText('Live', { exact: true }).waitFor()
  await s.getByLabel('Notifications, 2 unread').click()
  await s.locator('dialog article').nth(2).waitFor()
  assert.equal(3, await s.locator('dialog article').count())
  await w.getByRole('button', { name: 'Close', exact: true }).click()
  await s.getByRole('button', { name: 'Close', exact: true }).click()
  await w.getByRole('link', { name: 'Analytics' }).click()
  await w.getByText('100%', { exact: true }).waitFor()
  await w.locator('.bars .entry').last().getByText('1').waitFor()
  await s.getByRole('link', { name: 'Movements' }).click()
  await s.getByText('2 records').waitFor()
  console.log(
    'Student mobile width',
    await s.locator('body').evaluate((el) => el.scrollWidth),
  )
  await w.getByRole('link', { name: 'Audit history' }).click()
  await w.locator('select[name=action]').selectOption('qr_verified')
  await w.getByText('Apply filters').click()
  await w.getByText('2 records').waitFor()
  await w.getByText('Clear', { exact: true }).click()
  await w.getByText('9 records').waitFor()
  await w.setViewportSize({ width: 390, height: 850 })
  await w.getByRole('link', { name: 'Analytics' }).click()
  await w.getByText('100%', { exact: true }).waitFor()
  console.log(
    'Warden mobile width',
    await w.locator('body').evaluate((el) => el.scrollWidth),
  )
  for (const width of [320, 390, 768, 1280])
    for (const p of [s, w, g]) {
      await p.setViewportSize({ width, height: 850 })
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        p.url() + ' overflows at ' + width,
      )
    }
  assert.deepEqual(errors, [])
  console.log('Browser acceptance checks passed.')
} finally {
  console.info = info
  await browser?.close()
  await hub.close()
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === db)
    await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
  await ui.close()
}
