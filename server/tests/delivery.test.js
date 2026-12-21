import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import nodemailer from 'nodemailer'
import OTP from '../models/OTP.js'
import { issue, consume, validateConfig } from '../services/otp.js'

test('restricted delivery isolates one address and fails closed', async (t) => {
  const email = 'iit2024999@iiita.ac.in'
  Object.assign(process.env, {
    NODE_ENV: 'test',
    JWT_SECRET: randomUUID(),
    OTP_SECRET: randomUUID(),
    EMAIL_MODE: 'restricted',
    OTP_TEST_EMAIL: email.toUpperCase(),
    SMTP_FROM: 'sender@example.test',
    SMTP_USER: 'demo',
    SMTP_PASS: '',
  })
  await mongoose.connect(
    'mongodb://127.0.0.1:27017/campuspass_test_' + randomUUID(),
  )
  t.after(async () => {
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  await OTP.init()
  const logs = [],
    sent = []
  t.mock.method(console, 'info', (...args) => logs.push(args))
  t.mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (message) => {
      sent.push(message)
      return { accepted: [email] }
    },
  }))
  await assert.rejects(issue(email, 'reset'), { status: 503 })
  assert.equal(logs.length, 0)
  process.env.SMTP_PASS = randomUUID()
  for (const purpose of ['verify', 'reset']) {
    await issue(email, purpose)
    const message = sent.at(-1)
    assert.deepEqual(message.envelope.to, [email])
    assert.equal(message.to, email)
    await consume(email, purpose, message.text.match(/[0-9]{6}/)[0])
    await issue('iec2024999@iiita.ac.in', purpose)
  }
  assert.equal(sent.length, 2)
  assert.equal(logs.length, 2)
  assert.ok(logs.every((row) => row[1] === 'iec2024999@iiita.ac.in'))
  nodemailer.createTransport.mock.mockImplementation(() => ({
    sendMail: async () => {
      throw Error()
    },
  }))
  await assert.rejects(issue(email, 'reset'), { status: 503 })
  assert.equal(await OTP.countDocuments({ email }), 0)
  assert.equal(logs.length, 2)
  process.env.NODE_ENV = 'production'
  assert.throws(validateConfig)
  process.env.NODE_ENV = 'development'
  process.env.OTP_TEST_EMAIL = email + ',other@example.test'
  assert.throws(validateConfig)
})
