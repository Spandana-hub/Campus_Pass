import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { io } from 'socket.io-client'
import bcrypt from 'bcryptjs'
import app from '../app.js'
import { attachRealtime } from '../services/realtime.js'
import User from '../models/User.js'
import Notification from '../models/Notification.js'
import Outpass from '../models/Outpass.js'
import { retryPending, pending } from '../services/notifications.js'

test(
  'live delivery, private rooms, offline recovery and notification ownership',
  { timeout: 18000 },
  async (t) => {
    process.env.JWT_SECRET = randomUUID()
    const origin = process.env.CLIENT_URL || 'http://localhost:5173'
    await mongoose.connect(
      'mongodb://127.0.0.1:27017/campuspass_test_' + randomUUID(),
    )
    const server = createServer(app),
      hub = attachRealtime(server, app),
      clients = []
    t.after(async () => {
      for (const client of clients) client.disconnect()
      await new Promise((resolve) => hub.close(resolve))
      await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    })
    await Promise.all([Notification.init(), User.init(), Outpass.init()])
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = 'http://127.0.0.1:' + server.address().port
    function socket(headers) {
      const client = io(base, {
        extraHeaders: headers,
        transports: ['websocket'],
        reconnection: false,
        autoConnect: false,
      })
      clients.push(client)
      return client
    }
    const anonymous = socket({ origin })
    anonymous.connect()
    await once(anonymous, 'connect_error')
    const password = randomUUID(),
      passwordHash = await bcrypt.hash(password, 4)
    async function account(role, name, hostel) {
      const email = name + '@example.test'
      const user = await User.create({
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
        origin,
        'content-type': 'application/json',
        'X-CampusPass': '1',
      }
      const call = (path, body, method = body ? 'POST' : 'GET') =>
        fetch(base + '/api/' + path, {
          headers,
          method,
          body: JSON.stringify(body),
        })
      const login = await call('auth/login', { email, password, role })
      headers.cookie = login.headers.get('set-cookie').split(';')[0]
      const client = socket({ origin, cookie: headers.cookie })
      client.connect()
      await once(client, 'connect')
      const inbox = async () => (await call('notifications')).json()
      return { client, call, inbox, user }
    }
    const student = await account('student', 'learner', 'A'),
      warden = await account('warden', 'staff', 'A'),
      other = await account('warden', 'elsewhere', 'B')
    const leaked = []
    other.client.onAny((event) => leaked.push(event))
    other.client.emit('join', 'hostel:A')
    other.client.emit('join', 'user:' + student.user.id)
    const received = once(warden.client, 'notification:new')
    const response = await student.call('outpasses', {
      departureDate: new Date(Date.now() + 60000),
      returnDate: new Date(Date.now() + 600000),
      purpose: 'Test',
      destination: 'Town',
    })
    assert.equal(response.status, 201)
    const { outpassId } = await response.json()
    await received
    const approved = once(student.client, 'dashboard:update')
    const decide = (status) =>
      warden.call('outpasses/' + outpassId + '/status', { status }, 'PATCH')
    assert.equal((await decide('approved')).status, 200)
    assert.deepEqual(await approved, ['approved'])
    const [note] = await student.inbox()
    assert.equal(note.type, 'approved')
    assert.equal(
      (await other.call('notifications/' + note._id + '/read', {}, 'PATCH'))
        .status,
      404,
    )
    assert.equal((await student.inbox())[0].isRead, false)
    await student.call('notifications/' + note._id + '/read', {}, 'PATCH')
    student.client.disconnect()
    assert.equal((await decide('revoked')).status, 200)
    student.client.connect()
    await once(student.client, 'connect')
    assert.deepEqual(
      (await student.inbox()).map((n) => [n.type, n.isRead]),
      [
        ['revoked', false],
        ['approved', true],
      ],
    )
    await student.call('notifications/read-all', {}, 'PATCH')
    await Outpass.updateOne(
      { outpassId },
      { $push: { pendingEvents: pending('revoked') } },
    )
    await retryPending(app)
    assert.deepEqual(
      (await student.inbox()).map((n) => n.isRead),
      [true, true],
    )
    assert.equal((await warden.inbox()).length, 1)
    assert.deepEqual(await other.inbox(), [])
    assert.deepEqual(leaked, [])
    const disconnected = once(student.client, 'disconnect')
    await student.call('auth/logout', {})
    await disconnected
  },
)
