import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { io } from 'socket.io-client'
import { cloudConfig, configureCloud } from '../config/cloud.js'

const env = {
  CLOUD_STUDENT_EMAIL: 'iib2024999@iiita.ac.in',
  CLOUD_OTP_SECRET: randomBytes(32).toString('hex'),
  BREVO_API_KEY: 'test-key', BREVO_SENDER: 'sender@example.test',
  CLOUD_ORIGIN: 'https://demo.example.org',
  CLOUD_MONGO_URI: 'mongodb+srv://test:fixture@cluster.mongodb.net/campuspass_demo',
  CLOUD_JWT_SECRET: randomBytes(32).toString('hex'),
}
test('cloud rejects local credentials, unsafe origins and database overrides', () => {
  for (const override of [
    { CLOUD_ORIGIN: 'http://demo.example.org' },
    { CLOUD_ORIGIN: env.CLOUD_ORIGIN + '/login' },
    { CLOUD_JWT_SECRET: 'a'.repeat(64) },
    { CLOUD_MONGO_URI: 'mongodb://localhost/campuspass' },
    { CLOUD_MONGO_URI: env.CLOUD_MONGO_URI + '?tls=false' },
    { CLOUD_MONGO_URI: env.CLOUD_MONGO_URI.replace('_demo', '') },
    { CLOUD_STUDENT_EMAIL: 'other@example.org' }, { BREVO_API_KEY: '' },
    { CLOUD_OTP_SECRET: env.CLOUD_JWT_SECRET },
    { SMTP_PASS: 'fixture' }, { EMAIL_MODE: 'console' }, { PORT: '0' },
  ]) assert.throws(() => cloudConfig({ ...env, ...override }))
})

test('cloud demo behind simulated HTTPS ingress', { timeout: 60000 }, async t => {
  configureCloud(cloudConfig(env))
  const { default: app } = await import('../app.js')
  const { default: User } = await import('../models/User.js')
  const { attachRealtime } = await import('../services/realtime.js')
  const db = 'campuspass_test_' + randomUUID()
  await mongoose.connect('mongodb://127.0.0.1:27017/' + db, { serverSelectionTimeoutMS: 3000 })
  const server = createServer(app)
  const hub = attachRealtime(server, app)
  const clients = []
  t.after(async () => {
    for (const client of clients) client.disconnect()
    await hub.close()
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  const headers = {
    host: 'demo.example.org', origin: env.CLOUD_ORIGIN,
    'x-forwarded-proto': 'https', 'x-forwarded-for': '192.0.2.1',
    'x-campuspass': '1', 'content-type': 'application/json',
  }
  function call(path, data, extra = {}) {
    return new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path,
        method: data ? 'POST' : 'GET', headers: { ...headers, ...extra } }, res => {
        let body = ''
        res.on('data', chunk => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
      })
      req.on('error', reject)
      req.end(data ? JSON.stringify(data) : undefined)
    })
  }
  assert.equal((await call('/api/health')).status, 200)
  assert.match((await call('/login')).body, /id="root"/)
  assert.match((await call('/sw.js')).headers['content-type'], /javascript/)
  assert.equal((await call('/api/jobs/deadlines', {})).status, 404)
  process.env.DEADLINE_JOB_KEY = randomUUID()
  assert.equal((await call('/api/jobs/deadlines', {})).status, 403)
  assert.equal((await call('/api/jobs/deadlines', {}, {
    authorization: 'Bearer ' + process.env.DEADLINE_JOB_KEY,
  })).status, 204)
  assert.equal((await call('/login', null, { 'x-forwarded-proto': 'http' })).status, 403)
  assert.equal((await call('/login', null, { host: 'other.test' })).status, 403)
  assert.equal((await call('/api/auth/me')).status, 401)
  for (const path of ['register','verify-otp','resend-otp','forgot-password','reset-password'])
    assert.equal((await call('/api/auth/' + path, { email: 'iib2024001@iiita.ac.in' })).status, 403)
  const { staff } = await import('../config/staff.js')
  const { provisionStaff } = await import('../config/cloudStaff.js')
  const staffPassword = randomUUID()
  const hashes = {}
  for (const row of staff) hashes[row.employeeId] = await bcrypt.hash(staffPassword, 12)
  process.env.CLOUD_STAFF_HASHES = JSON.stringify(hashes)
  await provisionStaff()
  await provisionStaff()
  assert.equal(await User.countDocuments(), 10)
  for (const row of [staff[7], staff[8]])
    assert.equal((await call('/api/auth/login', { email: row.email,
      role: row.role, password: staffPassword })).status, 200)
  const messages = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email')
    assert.equal(options.headers['api-key'], 'test-key')
    messages.push(JSON.parse(options.body))
    return Response.json({ messageId: 'test' })
  })
  const email = env.CLOUD_STUDENT_EMAIL
  const password = randomUUID()
  const registration = { email, enrollmentNumber: 'IIB2024999', hostel: 'GH3',
    name: 'Test', roomNumber: '100', password, confirmPassword: password }
  assert.equal((await call('/api/auth/register', registration)).status, 202)
  const code = () => messages.at(-1).textContent.match(/\d{6}/)[0]
  assert.equal((await call('/api/auth/verify-otp', { email, code: code() })).status, 201)
  assert.equal((await call('/api/auth/forgot-password', { email })).status, 200)
  assert.equal(messages.length, 2)
  for (const message of messages) assert.deepEqual(message.to, [{ email }])
  const next = randomUUID()
  assert.equal((await call('/api/auth/reset-password', { email, code: code(),
    password: next, confirmPassword: next })).status, 200)
  const owner = await call('/api/auth/login', { email, password: next, role: 'student' })
  assert.equal(owner.status, 200)
  const auth = { cookie: owner.headers['set-cookie'][0].split(';')[0] }
  assert.equal(JSON.parse((await call('/api/alerts', null, auth)).body).emailEnabled, false)
  for (const enabled of [true, false]) {
    assert.equal((await call('/api/alerts/email', { enabled }, auth)).status, 200)
    assert.equal(JSON.parse((await call('/api/alerts', null, auth)).body).emailEnabled, enabled)
  }
  const login = '/api/auth/login'
  const body = { email: 'student@campuspass.test', password: randomUUID(), role: 'student' }
  const student = await User.create({ name: 'Demo', email: body.email, role: body.role, hostel: 'GH3',
    enrollmentNumber: 'TEST001', roomNumber: '100', isEmailVerified: true,
    passwordHash: await bcrypt.hash(body.password, 4) })
  assert.equal((await call(login, body, { origin: 'https://other.test' })).status, 403)
  assert.equal((await call(login, { ...body, email: 'student@iiita.ac.in' })).status, 401)
  const expired = jwt.sign({ version: student.version }, env.CLOUD_JWT_SECRET,
    { subject: student.id, expiresIn: -1 })
  assert.equal((await call('/api/auth/me', null, { cookie: 'session=' + expired })).status, 401)
  const response = await call(login, body)
  assert.equal(response.status, 200)
  const session = response.headers['set-cookie'][0]
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict']) assert.ok(session.includes(flag))
  const cookie = session.split(';')[0]
  assert.equal((await call('/api/alerts/email', { enabled: true }, { cookie })).status, 403)
  assert.equal((await call('/api/auth/portal/warden', null, { cookie })).status, 403)
  async function socket(origin, event) {
    const client = io('http://127.0.0.1:' + port, { extraHeaders: { ...headers, origin, cookie },
      transports: ['websocket'], reconnection: false, autoConnect: false })
    clients.push(client)
    client.connect()
    await once(client, event)
  }
  await socket('https://other.test', 'connect_error')
  await socket(env.CLOUD_ORIGIN, 'connect')
  assert.equal((await call('/api/auth/logout', {}, { cookie })).status, 200)
  assert.equal((await call('/api/auth/me', null, { cookie })).status, 401)
  for (let i = 0; i < 40; i++) await call(login, {})
  assert.equal((await call(login, {})).status, 429)
  assert.equal((await call(login, body, { 'x-forwarded-for': '192.0.2.2' })).status, 200)
})
