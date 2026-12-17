import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import User from '../models/User.js'
import Outpass from '../models/Outpass.js'
import app from '../app.js'

test('outpass workflow, scopes and concurrent writes', async (t) => {
  process.env.JWT_SECRET = randomUUID()
  await mongoose.connect(
    'mongodb://127.0.0.1:27017/campuspass_test_' + randomUUID(),
  )
  t.after(async () => {
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  await Promise.all([User.init(), Outpass.init()])
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  const password = randomUUID(),
    passwordHash = await bcrypt.hash(password, 4)
  async function account(role, name, hostel) {
    const email = name + '@example.test'
    await User.create({
      email,
      name,
      role,
      passwordHash,
      isEmailVerified: true,
      ...(role === 'student'
        ? { hostel, roomNumber: '101', enrollmentNumber: name }
        : { employeeId: name, assignedHostels: [hostel] }),
    })
    const headers = {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      'content-type': 'application/json',
      'X-CampusPass': '1',
    }
    const auth = await fetch(base + 'auth/login', {
      headers,
      method: 'POST',
      body: JSON.stringify({ email, password, role }),
    })
    assert.equal(auth.status, 200)
    headers.cookie = auth.headers.get('set-cookie').split(';')[0]
    return async (path = '', body) => {
      const r = await fetch(base + 'outpasses' + path, {
        headers,
        method: body ? (path ? 'PATCH' : 'POST') : 'GET',
        body: JSON.stringify(body),
      })
      return { status: r.status, data: await r.json() }
    }
  }
  const student = await account('student', 'student', 'A'),
    other = await account('student', 'other', 'A')
  const warden = await account('warden', 'warden', 'A'),
    wrong = await account('warden', 'wrong', 'B'),
    guard = await account('guard', 'guard', 'A')
  const date = (h) => new Date(Date.now() + h * 3600000).toISOString()
  const form = {
    departureDate: date(2),
    returnDate: date(4),
    purpose: 'Family visit',
    destination: 'Town',
    hostel: 'B',
    status: 'approved',
  }
  assert.equal((await fetch(base + 'outpasses')).status, 401)
  assert.equal((await guard()).status, 403)
  assert.equal((await warden('', form)).status, 403)
  for (const change of [
    { departureDate: date(-1) },
    { returnDate: date(1) },
    { purpose: ' ' },
    { departureDate: 'bad' },
  ])
    assert.equal((await student('', { ...form, ...change })).status, 400)
  const submissions = await Promise.all([student('', form), student('', form)])
  assert.deepEqual(submissions.map((r) => r.status).sort(), [201, 409])
  assert.equal(
    (
      await student('', {
        ...form,
        departureDate: date(3),
        returnDate: date(6),
      })
    ).status,
    409,
  )
  const [pass] = (await warden()).data
  assert.equal(pass.hostel, 'A')
  assert.equal(pass.status, 'pending')
  assert.equal(pass.studentId.name, 'student')
  const path = '/' + pass.outpassId,
    review = path + '/status'
  const approval = { status: 'approved', remarks: 'Approved for travel' }
  for (const outsider of [other, wrong]) {
    assert.deepEqual((await outsider()).data, [])
    assert.equal((await outsider(path)).status, 404)
  }
  assert.equal((await wrong(review, approval)).status, 404)
  assert.equal((await student(review, approval)).status, 403)
  assert.equal((await guard(review, approval)).status, 403)
  const results = await Promise.all([
    warden(review, approval),
    warden(review, approval),
  ])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  assert.equal((await warden(review, { status: 'rejected' })).status, 409)
  const approved = (await student(path)).data
  assert.equal(approved.wardenRemarks, approval.remarks)
  assert.equal(approved.reviewedBy.name, 'warden')
  assert.ok(approved.reviewedAt)
  assert.equal(
    (await warden(review, { status: 'revoked', remarks: 'Changed' })).status,
    200,
  )
  assert.equal((await warden(review, { status: 'revoked' })).status, 409)
  const revoked = (await student(path)).data
  assert.equal(revoked.revocationRemarks, 'Changed')
  assert.equal(revoked.wardenRemarks, approval.remarks)
  assert.deepEqual(
    (await Outpass.findOne({ outpassId: pass.outpassId })).audit.map(
      (e) => e.action,
    ),
    ['submitted', 'approved', 'revoked'],
  )
  const next = await student('', form)
  assert.equal(next.status, 201)
  assert.equal(
    (
      await warden('/' + next.data.outpassId + '/status', {
        status: 'rejected',
      })
    ).status,
    200,
  )
  assert.equal(
    (await student('/' + next.data.outpassId)).data.status,
    'rejected',
  )
})
