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
      const r = await fetch(
        base + (path.startsWith('guard/') ? path : 'outpasses' + path),
        {
          headers,
          method: body ? (path.endsWith('/status') ? 'PATCH' : 'POST') : 'GET',
          body: JSON.stringify(body),
        },
      )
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
  const beforeRevoke = (await student(path + '/qr', { purpose: 'exit' })).data
    .token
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
    ['submitted', 'approved', 'qr_generated_exit', 'revoked', 'qr_revocation'],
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
  const gate = 'guard/verify-qr'
  const scan = (token, confirm = true) => guard(gate, { token, confirm })
  assert.match((await scan(beforeRevoke)).data.error, /revoked/)
  assert.equal((await scan('bad')).status, 409)
  assert.equal((await student(gate, { token: 'bad' })).status, 403)
  assert.equal((await student(path + '/qr', { purpose: 'exit' })).status, 409)
  assert.equal(
    (await student('/' + next.data.outpassId + '/qr', { purpose: 'exit' }))
      .status,
    409,
  )
  const id = (await student('', form)).data.outpassId
  const url = '/' + id
  const generate = (purpose = 'exit') => student(url + '/qr', { purpose })
  const change = (changes) =>
    Outpass.updateOne({ outpassId: id }, { $set: changes })
  assert.equal((await generate()).status, 409)
  await warden(url + '/status', approval)
  assert.equal((await other(url + '/qr', { purpose: 'exit' })).status, 404)
  assert.equal((await generate('entry')).status, 409)
  const first = (await generate()).data.token
  assert.match((await scan(first)).data.error, /window/)
  await change({
    departureDate: new Date(date(-2)),
    'tokens.0.expiresAt': new Date(0),
  })
  assert.match((await scan(first)).data.error, /expired/)
  const replaced = (await generate()).data.token
  const exit = (await generate()).data.token
  assert.match((await scan(replaced)).data.error, /replaced/)
  assert.equal((await scan(exit, false)).data.name, 'student')
  assert.equal((await student(url)).data.tokens, undefined)
  const scans = await Promise.all([scan(exit), scan(exit)])
  assert.deepEqual(scans.map((r) => r.status).sort(), [200, 409])
  assert.match((await scan(exit)).data.error, /already used/)
  assert.equal((await generate()).status, 409)
  const old = (await generate('entry')).data.token
  await warden(url + '/status', { status: 'revoked' })
  assert.match((await scan(old)).data.error, /revoked/)
  await change({ returnDate: new Date(date(-1)) })
  const entry = (await generate('entry')).data.token
  assert.equal((await scan(entry)).data.late, true)
  assert.equal((await scan(entry)).status, 409)
  const saved = await Outpass.findOne({ outpassId: id })
  assert.equal(saved.movementStatus, 'returned')
  assert.deepEqual(
    saved.movements.map((m) => m.movementType),
    ['exit', 'entry'],
  )
  assert.ok(!JSON.stringify(saved).includes(exit))
  assert.equal(saved.audit.filter((a) => a.action === 'qr_verified').length, 2)
  const stats = (await guard('guard/summary')).data
  assert.equal(stats.count, 2)
  assert.ok(stats.failures.length)
})
