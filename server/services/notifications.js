import User from '../models/User.js'
import Notification from '../models/Notification.js'
import Outpass from '../models/Outpass.js'

import { sendAlerts } from './alerts.js'

const ist = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
})
const labels = {
  submitted: 'New application',
  approved: 'Application approved',
  rejected: 'Application rejected',
  revoked: 'Permission revoked',
  exit: 'Campus exit recorded',
  entry: 'Campus return recorded',
  overdue: 'Return overdue',
  reminder_60: 'Return reminder · 1 hour',
  reminder_30: 'Return reminder · 30 minutes',
  reminder_15: 'Return reminder · 15 minutes',
}
export function describe(pass, type) {
  let message = labels[type]
  if (['exit', 'approved', 'overdue'].includes(type) || type.startsWith('reminder_'))
    message += ' · ' + (type === 'overdue' ? 'Due ' : 'Return by ') + ist.format(pass.returnDate) + ' IST'
  if (type === 'entry' && pass.actualReturnTime > pass.returnDate)
    message += ' · Late by ' + Math.ceil((pass.actualReturnTime - pass.returnDate) / 60000) + ' min'
  return message
}

export function pending(type) {
  return { type, createdAt: new Date() }
}

// The pending event is committed with the outpass. Upserts preserve read state on retries.
export async function deliver(app, outpassId) {
  try {
    const pass = await Outpass.findOne({ outpassId })
      .select('studentId hostel pendingEvents returnDate actualReturnTime deadlineStage movementStatus')
      .lean()
    if (!pass) return
    const io = app.get('io')
    for (const { type, createdAt } of pass.pendingEvents ?? []) {
      const timed = type.startsWith('reminder_') || type === 'overdue'
      if (timed && (pass.movementStatus !== 'outside' || pass.deadlineStage !== type)) {
        await Outpass.updateOne({ outpassId }, { $pull: { pendingEvents: { type } } }, { timestamps: false })
        continue
      }
      const recipients = []
      if (type !== 'submitted') recipients.push(pass.studentId)
      if (['submitted', 'exit', 'entry', 'overdue'].includes(type)) {
        recipients.push(
          ...(await User.distinct('_id', {
            role: 'warden',
            assignedHostels: pass.hostel,
            isEmailVerified: true,
          })),
        )
      }
      const users = await User.find({ _id: { $in: recipients } })
        .select('role email enrollmentNumber returnEmails').lean()
      const student = users.find(u => u.role === 'student')
      const message = describe(pass, type)
      for (const { _id: userId, role } of users) {
        const key = { userId, relatedOutpassId: outpassId, type }
        await Notification.updateOne(
          key,
          {
            $setOnInsert: {
              message: (role === 'warden' && student ? student.enrollmentNumber + ' · ' + pass.hostel + ' · ' : '') +
                message + ' · ' + outpassId,
              createdAt,
              isRead: false,
            },
          },
          { upsert: true },
        )
      }
      const result = await Outpass.updateOne(
        { outpassId, 'pendingEvents.type': type },
        { $pull: { pendingEvents: { type } } },
        { timestamps: false },
      )
      if (!result.modifiedCount) continue
      if (io && ['exit', 'entry', 'overdue'].includes(type))
        io.to('guards').emit('dashboard:update', type)
      if (io) {
        io.to('user:' + pass.studentId)
          .to('hostel:' + pass.hostel)
          .emit('dashboard:update', type)
        for (const id of recipients) io.to('user:' + id).emit('notification:new')
      }
      // External delivery is best effort. Only the successful queue claimant sends.
      if (timed && !await Outpass.exists({ outpassId, movementStatus: 'outside', deadlineStage: type })) continue
      await Promise.allSettled(users.map(user => sendAlerts(user, type, message)))
    }
  } catch {
    console.warn('Notification delivery pending. Will retry.')
  }
}

export async function retryPending(app) {
  const waiting = await Outpass.find({ 'pendingEvents.0': { $exists: true } })
    .select('outpassId')
    .limit(100)
  for (const pass of waiting) await deliver(app, pass.outpassId)
}
