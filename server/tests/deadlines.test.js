import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { pushTransport } from '../services/alerts.js'
import { checkDeadlines, stage } from '../services/deadlines.js'
import { describe, deliver, pending } from '../services/notifications.js'
import { Subscription, validSubscription } from '../services/alerts.js'
import Notification from '../models/Notification.js'
import Outpass from '../models/Outpass.js'
import User from '../models/User.js'

const due = new Date('2027-01-03T20:00:00+05:30')
const before = minutes => new Date(+due - minutes * 60000)
const trip = { movementStatus: 'outside', actualExitTime: before(3000), returnDate: due }
test('multi-day reminders use the approved deadline and skip missed thresholds', () => {
  assert.equal(stage(trip, before(1440)), null)
  assert.equal(stage(trip, before(29)), 'reminder_30')
  assert.equal(stage({ ...trip, actualExitTime: before(18) }, before(17)), null)
  assert.equal(stage({ ...trip, movementStatus: 'returned' }, due), null)
  assert.equal(stage({ ...trip, movementStatus: 'not_exited' }, due), null)
  assert.match(describe(trip, 'exit'), /8:00 pm IST/i)
  assert.match(describe({ ...trip, actualReturnTime: before(-9) }, 'entry'), /Late by 9 min/)
})

test('deadline jobs are idempotent, hostel scoped and stop on return', async t => {
  const db = 'campuspass_test_' + randomUUID()
  await mongoose.connect('mongodb://127.0.0.1:27017/' + db)
  t.after(async () => {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  await Promise.all([User.init(), Notification.init(), Outpass.init(), Subscription.init()])
  const shared = { name: 'Test', passwordHash: 'fixture', isEmailVerified: true }
  const student = await User.create({ ...shared, role: 'student', enrollmentNumber: 'TEST01',
    hostel: 'GH3', roomNumber: '1', email: 'example@campuspass.test', returnEmails: true })
  const [own, other] = await User.create(['GH3','BH2'].map(h => ({ ...shared, role: 'warden',
    employeeId: h, email: h + '@campuspass.test', assignedHostels: [h] })))
  const sub = { userId: student._id, keys: { auth: 'a'.repeat(22), p256dh: 'b'.repeat(87) },
    endpoint: 'https://fcm.googleapis.com/fcm/send/example', expiresAt: new Date(Date.now()+86400000) }
  assert.ok(validSubscription(sub))
  assert.equal(validSubscription({ ...sub, endpoint: 'https://example.org/' }), false)
  await Subscription.create(sub)
  const pushes = [], emails = [], events = []
  Object.assign(process.env, { CAMPUSPASS_CLOUD: '1', CLOUD_STUDENT_EMAIL: student.email,
    VAPID_PRIVATE_KEY: 'test', VAPID_PUBLIC_KEY: 'test', VAPID_SUBJECT: 'mailto:admin@example.org' })
  t.mock.method(pushTransport, 'sendNotification', async (_, payload) => pushes.push(payload))
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    emails.push(JSON.parse(options.body))
    return Response.json({ messageId: 'fixture' })
  })
  const io = { to() { return this }, emit(event) { events.push(event) } }
  const app = { get: () => io }
  const pass = await Outpass.create({ ...trip, outpassId: 'TEST', studentId: student.id,
    hostel: 'GH3', status: 'approved' })
  for (const remaining of [61,60,30,15,0,-1])
    await Promise.all([1,2].map(() => checkDeadlines(app, before(remaining))))
  const types = user => Notification.distinct('type', { userId: user._id })
  assert.deepEqual((await types(student)).sort(), ['overdue','reminder_15','reminder_30','reminder_60'])
  assert.deepEqual(await types(own), ['overdue'])
  assert.deepEqual(await types(other), [])
  assert.equal(events.filter(e => e === 'notification:new').length, 5)
  assert.equal(pushes.length, 4)
  assert.equal(emails.length, 4)
  assert.ok(emails.every(m => m.to.length === 1 && m.to[0].email === student.email))
  await Outpass.updateOne({ _id: pass.id }, { movementStatus: 'returned',
    actualReturnTime: before(-5), pendingEvents: [pending('reminder_15'), pending('entry')] })
  await deliver(app, 'TEST')
  await checkDeadlines(app, before(-10))
  assert.equal(emails.length, 4)
  assert.equal(pushes.length, 5)
  assert.match((await Notification.findOne({ userId: own.id, type: 'entry' })).message, /TEST01.*Late by 5 min/)
})
