import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import app from '../app.js'
import OTP from '../models/OTP.js'
import User from '../models/User.js'

test('student verification, access controls and recovery', async (t) => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    EMAIL_MODE: 'console',
    JWT_SECRET: randomUUID(),
    OTP_SECRET: randomUUID(),
    CLIENT_URL: 'http://localhost:5173',
    EMAIL_DOMAIN: '',
  })
  await mongoose.connect(
    'mongodb://127.0.0.1:27017/campuspass_test_' + randomUUID(),
  )
  t.after(async () => {
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  await Promise.all([User.init(), OTP.init()])
  let code
  t.mock.method(console, 'info', (...args) => {
    code = args.at(-1)
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.close())
  let cookie = ''
  async function request(path, status, body, origin = process.env.CLIENT_URL) {
    const response = await fetch(
      'http://127.0.0.1:' + server.address().port + '/api/auth/' + path,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          origin,
          cookie,
          'Content-Type': 'application/json',
          'X-CampusPass': '1',
        },
        body: JSON.stringify(body),
      },
    )
    assert.equal(response.status, status, path)
    if (path === 'login' && status === 200) {
      const header = response.headers.get('set-cookie')
      assert.match(header, /HttpOnly/)
      cookie = header.split(';')[0]
    }
    const data = await response.json()
    assert.ok(!data.passwordHash && !data.code && !data.token)
    return data
  }
  const email = 'iec2024001@iiita.ac.in'
  for (const invalid of [
    'test@example.test',
    'test@sub.iiita.ac.in',
    'test@iiita.ac.in.example',
    'test@fakeiiita.ac.in',
    'a..b@iiita.ac.in',
  ]) {
    await request('register', 400, { email: invalid })
    await request('verify-otp', 400, { email: invalid, code: '000000' })
    await request('resend-otp', 400, { email: invalid })
  }
  assert.equal(await OTP.countDocuments(), 0)
  const password = randomUUID()
  const body = {
    email: email.toUpperCase(),
    password,
    confirmPassword: password,
    role: 'warden',
    name: 'Test Student',
    hostel: ' gh3 ',
    roomNumber: '1',
    enrollmentNumber: 'iec2024001',
  }
  await request('register', 400, { ...body, email: 'iit2024001@iiita.ac.in' })
  await request('register', 400, { ...body, hostel: 'BH6' })
  await request('register', 403, body, 'https://example.org')
  assert.match(
    (await request('register', 202, body)).message,
    /backend terminal/,
  )
  await request('resend-otp', 429, { email })
  await request('verify-otp', 400, { email, code: '000000' })
  for (let i = 0; i < 4; i++)
    await request('verify-otp', 400, { email, code: '000000' })
  await request('verify-otp', 400, { email, code })
  await OTP.updateOne({ email }, { attempts: 0, expiresAt: new Date(0) })
  await request('verify-otp', 400, { email, code })
  await OTP.deleteMany({ email })
  assert.match(
    (await request('register', 202, body)).message,
    /backend terminal/,
  )
  await request('verify-otp', 201, { email, code })
  await request('verify-otp', 400, { email, code })
  await request('register', 409, body)
  await request('login', 401, body)
  body.role = 'student'
  await request('login', 200, body)
  const profile = await request('me', 200)
  assert.equal(profile.role, 'student')
  assert.equal(profile.hostel, 'GH3')
  await request('portal/warden', 403)
  await request('portal/guard', 403)
  await request('portal/student', 200)
  await request('forgot-password', 200, { email })
  body.password = body.confirmPassword = randomUUID()
  await request('reset-password', 400, { ...body, code: '000000' })
  await request('reset-password', 200, { ...body, code })
  await request('me', 401)
  await request('login', 401, { ...body, password })
  await request('login', 200, body)
  await request('logout', 200, {})
  await request('me', 401)
})
import { checkStudentEmail } from '../controllers/auth.js'
test('branch format and enrollment pairing', () => {
  process.env.EMAIL_DOMAIN = 'iiita.ac.in'
  for (const id of ['IIT2025001', 'IEC2024017', 'IIB2023012'])
    checkStudentEmail(id.toLowerCase() + '@iiita.ac.in', id)
  for (const id of ['ABC2024001', 'IEC202401', 'IIT20240012', 'IIB20A4001'])
    assert.throws(() =>
      checkStudentEmail(id.toLowerCase() + '@iiita.ac.in', id),
    )
  assert.throws(() => checkStudentEmail('iit2024001@iiita.ac.in', 'IEC2024001'))
})
