import Outpass from '../models/Outpass.js'
import { deliver } from './notifications.js'

const minute = 60000
// Pick only the most relevant threshold after a restart. Never send a
// reminder whose scheduled time was before the student actually left.
export function stage(pass, now) {
  if (pass.movementStatus !== 'outside' || !pass.actualExitTime || pass.actualExitTime > now) return null
  if (pass.returnDate <= now) return 'overdue'
  for (const minutes of [15, 30, 60]) {
    const due = +pass.returnDate - minutes * minute
    if (+now >= due && +pass.actualExitTime <= due) return 'reminder_' + minutes
  }
  return null
}

export async function checkDeadlines(app, now = new Date()) {
  const due = Outpass.find({
    movementStatus: 'outside',
    returnDate: { $lte: new Date(+now + 60 * minute) },
    deadlineStage: { $ne: 'overdue' },
  }).select('outpassId movementStatus returnDate actualExitTime deadlineStage').lean().cursor()
  for await (const pass of due) {
    const type = stage(pass, now)
    if (!type || type === pass.deadlineStage) continue
    // Claim and queue in a single write. A simultaneous return wins if recorded first.
    const result = await Outpass.updateOne({
      _id: pass._id, movementStatus: 'outside', returnDate: pass.returnDate,
      deadlineStage: pass.deadlineStage ?? null,
    }, {
      $set: { deadlineStage: type },
      $push: { pendingEvents: { type, createdAt: now } },
    }, { timestamps: false })
    if (result.modifiedCount) await deliver(app, pass.outpassId)
  }
}
