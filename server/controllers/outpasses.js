import { pending, deliver } from '../services/notifications.js'
import { randomBytes } from 'node:crypto'
import Outpass from '../models/Outpass.js'
import { check } from '../services/otp.js'
import { audit } from '../services/audit.js'

function scope(user) {
  return user.role === 'student'
    ? { studentId: user._id }
    : { hostel: { $in: user.assignedHostels } }
}
function visible(query) {
  return query
    .select('-pendingEvents -audit -__v -activeHash -tokens -movements')
    .populate('studentId', 'name enrollmentNumber')
    .populate('reviewedBy revokedBy', 'name')
}
export async function list(req, res) {
  res.json(await visible(Outpass.find(scope(req.user)).sort({ createdAt: -1 })))
}
export async function detail(req, res) {
  const pass = await visible(
    Outpass.findOne({ ...scope(req.user), outpassId: req.params.id }),
  )
  check(pass, 'Application not found.', 404)
  res.json(pass)
}
function text(value, max) {
  check(
    typeof value === 'string' && value.trim() && value.length <= max,
    'Enter valid purpose and destination.',
  )
  return value.trim()
}
function date(value) {
  const parsed = new Date(typeof value === 'string' ? value : NaN)
  check(
    Number.isFinite(+parsed) && parsed.toISOString() === value,
    'Enter a valid date and time.',
  )
  return parsed
}
// Only one overlap check and insertion per student can run in this API process.
const submitting = new Set()
export async function submit({ user, body }, res) {
  const departureDate = date(body?.departureDate),
    returnDate = date(body.returnDate)
  check(
    departureDate > Date.now() && returnDate > departureDate,
    'Departure must be in the future and return must follow departure.',
  )
  const purpose = text(body.purpose, 200),
    destination = text(body.destination, 400)
  check(!submitting.has(user.id), 'A submission is already in progress.', 409)
  submitting.add(user.id)
  try {
    const conflict = await Outpass.exists({
      studentId: user._id,
      status: { $in: ['pending', 'approved'] },
      movementStatus: { $ne: 'returned' },
      departureDate: { $lt: returnDate },
      returnDate: { $gt: departureDate },
    })
    check(!conflict, 'These dates overlap an active application.', 409)
    const outpassId = 'CP-' + randomBytes(6).toString('hex').toUpperCase()
    await Outpass.create({
      outpassId,
      studentId: user._id,
      hostel: user.hostel,
      roomNumber: user.roomNumber,
      departureDate,
      returnDate,
      duration: (returnDate - departureDate) / 60000,
      purpose,
      destination,
      pendingEvents: [pending('submitted')],
      audit: [audit(user, 'submitted', outpassId)],
    })
    await deliver(res.app, outpassId)
    res.status(201).json({ outpassId })
  } finally {
    submitting.delete(user.id)
  }
}

export async function decide({ params, user, body }, res) {
  const status = body?.status,
    remarks = body?.remarks ?? ''
  check(
    ['approved', 'rejected', 'revoked'].includes(status),
    'Invalid decision.',
  )
  check(
    typeof remarks === 'string' && remarks.length <= 500,
    'Remarks must fit in 500 characters.',
  )
  const revoke = status === 'revoked'
  const filter = {
    ...scope(user),
    outpassId: params.id,
    status: revoke ? 'approved' : 'pending',
  }
  if (status === 'approved') filter.returnDate = { $gt: new Date() }
  if (revoke) filter.movementStatus = { $ne: 'returned' }
  const changes = revoke
    ? {
        revokedBy: user._id,
        revokedAt: new Date(),
        revocationRemarks: remarks.trim(),
      }
    : {
        reviewedBy: user._id,
        reviewedAt: new Date(),
        wardenRemarks: remarks.trim(),
      }
  const result = await Outpass.updateOne(filter, {
    $set: { status, ...changes },
    ...(revoke ? { $unset: { activeHash: 1 } } : {}),
    $push: {
      pendingEvents: pending(status),
      audit: revoke
        ? {
            $each: [
              audit(user, status, params.id),
              audit(user, 'qr_revocation', params.id),
            ],
          }
        : audit(user, status, params.id),
    },
  })
  if (!result.modifiedCount) {
    check(
      await Outpass.exists({ ...scope(user), outpassId: params.id }),
      'Application not found.',
      404,
    )
    check(
      false,
      'Application changed or is no longer eligible. Refresh and try again.',
      409,
    )
  }
  await deliver(res.app, params.id)
  res.json({ status })
}
