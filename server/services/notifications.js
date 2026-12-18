import User from '../models/User.js'
import Notification from '../models/Notification.js'
import Outpass from '../models/Outpass.js'

const labels = {
  submitted: 'New application',
  approved: 'Application approved',
  rejected: 'Application rejected',
  revoked: 'Permission revoked',
  exit: 'Campus exit recorded',
  entry: 'Campus return recorded',
}
export function pending(type) {
  return { type, createdAt: new Date() }
}

// The pending event is committed with the outpass. Upserts preserve read state on retries.
export async function deliver(app, outpassId) {
  try {
    const pass = await Outpass.findOne({ outpassId })
      .select('studentId hostel pendingEvents')
      .lean()
    if (!pass) return
    const io = app.get('io')
    for (const { type, createdAt } of pass.pendingEvents ?? []) {
      const recipients = []
      if (type !== 'submitted') recipients.push(pass.studentId)
      if (['submitted', 'exit', 'entry'].includes(type)) {
        recipients.push(
          ...(await User.distinct('_id', {
            role: 'warden',
            assignedHostels: pass.hostel,
            isEmailVerified: true,
          })),
        )
      }
      for (const userId of recipients) {
        const key = { userId, relatedOutpassId: outpassId, type }
        await Notification.updateOne(
          key,
          {
            $setOnInsert: {
              message: labels[type] + ' · ' + outpassId,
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
      if (!result.modifiedCount || !io) continue
      io.to('user:' + pass.studentId)
        .to('hostel:' + pass.hostel)
        .emit('dashboard:update', type)
      for (const id of recipients) io.to('user:' + id).emit('notification:new')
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
