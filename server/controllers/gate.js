import { pending, deliver } from '../services/notifications.js'
import { randomBytes, createHash } from 'node:crypto'
import QRCode from 'qrcode'
import mongoose from 'mongoose'
import Outpass from '../models/Outpass.js'
import { audit } from '../services/audit.js'
import { check } from '../services/otp.js'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const Failure = mongoose.model(
  'GateFailure',
  new mongoose.Schema({
    actorId: { type: mongoose.Schema.Types.ObjectId, index: true },
    actorRole: String,
    resourceType: String,
    resourceId: { type: String, index: true },
    action: String,
    outcome: String,
    createdAt: Date,
    reason: String,
  }),
)

export async function generate({ user, params, body }, res) {
  const filter = { outpassId: params.id, studentId: user._id }
  const pass = await Outpass.findOne(filter)
  check(pass, 'Application not found.', 404)
  const purpose = body?.purpose
  const entry = purpose === 'entry'
  check(entry || purpose === 'exit', 'Choose exit or entry.')
  check(
    pass.movementStatus === (entry ? 'outside' : 'not_exited'),
    'Invalid movement sequence.',
    409,
  )
  check(entry || pass.status === 'approved', 'Outpass not approved.', 409)
  check(entry || pass.returnDate > Date.now(), 'Exit window has closed.', 409)
  const token = randomBytes(32).toString('base64url')
  const image = await QRCode.toDataURL(token, { width: 300 })
  const expiresAt = new Date(Date.now() + 300000)
  const events = [audit(user, 'qr_generated_' + purpose, params.id)]
  if (pass.activeHash) events.unshift(audit(user, 'qr_replaced', params.id))
  const tokenHash = hash(token)
  const result = await Outpass.updateOne(
    {
      ...filter,
      status: pass.status,
      movementStatus: pass.movementStatus,
      activeHash: pass.activeHash ?? null,
    },
    {
      $set: { activeHash: tokenHash },
      $push: {
        tokens: { tokenHash, purpose, expiresAt, createdAt: new Date() },
        audit: { $each: events },
      },
    },
  )
  check(
    result.modifiedCount,
    'Pass changed. Refresh before generating again.',
    409,
  )
  res.json({ image, token, purpose, expiresAt })
}

function problem(pass, item, now) {
  if (!item) return 'Invalid token.'
  if (item.usedAt) return 'Token already used.'
  if (pass.activeHash !== item.tokenHash) return 'Token revoked or replaced.'
  if (item.expiresAt <= now) return 'Token expired.'
  if (!pass.studentId) return 'Student unavailable.'
  const entry = item.purpose === 'entry'
  if (pass.movementStatus !== (entry ? 'outside' : 'not_exited'))
    return 'Invalid movement sequence.'
  if (!entry && pass.status !== 'approved') return 'Outpass not approved.'
  if (!entry && (now < pass.departureDate || now >= pass.returnDate))
    return 'Outside permitted departure window.'
}

export async function verify({ user, body }, res) {
  const token = body?.token
  const digest =
    typeof token === 'string' && /^[\w-]{43}$/.test(token) ? hash(token) : null
  const pass = digest
    ? await Outpass.findOne({ 'tokens.tokenHash': digest }).populate(
        'studentId',
        'name enrollmentNumber',
      )
    : null
  const item = pass?.tokens.find((t) => t.tokenHash === digest)
  async function fail(reason) {
    await Failure.create({
      ...audit(
        user,
        reason === 'Token already used.'
          ? 'duplicate_scan'
          : 'verification_failed',
        pass?.outpassId ?? 'unknown',
      ),
      outcome: 'failure',
      reason,
    })
    res.status(409).json({ error: reason })
  }
  const now = new Date()
  const reason = problem(pass, item, now)
  if (reason) return fail(reason)
  const { purpose } = item
  const entry = purpose === 'entry'
  const details = {
    name: pass.studentId.name,
    enrollmentNumber: pass.studentId.enrollmentNumber,
    hostel: pass.hostel,
    outpassId: pass.outpassId,
    purpose,
  }
  if (body.confirm !== true) return res.json(details)
  const late = entry && now > pass.returnDate
  // Recheck eligibility in the write itself. Clearing activeHash invalidates every replay.
  const filter = {
    _id: pass._id,
    studentId: pass.studentId._id,
    activeHash: digest,
    movementStatus: entry ? 'outside' : 'not_exited',
    tokens: {
      $elemMatch: {
        tokenHash: digest,
        purpose,
        usedAt: null,
        expiresAt: { $gt: now },
      },
    },
    $expr: { $lt: ['$$NOW', item.expiresAt] },
  }
  if (!entry)
    Object.assign(filter, {
      status: 'approved',
      departureDate: { $lte: now },
      returnDate: { $gt: now },
      $expr: { $lt: ['$$NOW', { $min: ['$returnDate', item.expiresAt] }] },
    })
  const update = {
    $set: {
      updatedAt: now,
      'tokens.$.usedAt': now,
      movementStatus: entry ? 'returned' : 'outside',
      [entry ? 'actualReturnTime' : 'actualExitTime']: now,
    },
    $unset: { activeHash: 1 },
    $push: {
      pendingEvents: pending(purpose),
      movements: {
        movementType: purpose,
        verifiedBy: user._id,
        timestamp: now,
        isLateReturn: late,
      },
      audit: {
        $each: [
          audit(user, 'qr_verified', pass.outpassId),
          audit(user, purpose, pass.outpassId),
        ],
      },
    },
  }
  let result
  try {
    result = await Outpass.collection.updateOne(filter, update)
  } catch (err) {
    if (err.code === 11000) return fail('Student already outside campus.')
    throw err
  }
  if (!result.modifiedCount) {
    const latest = await Outpass.findById(pass._id)
    return fail(
      problem(
        latest,
        latest?.tokens.find((t) => t.tokenHash === digest),
        new Date(),
      ) || 'Pass changed. Scan again.',
    )
  }
  await deliver(res.app, pass.outpassId)
  res.app
    .get('io')
    ?.to('user:' + user.id)
    .emit('dashboard:update', purpose)
  res.json({ ...details, late, recorded: true })
}

export async function summary({ user }, res) {
  const [summary] = await Outpass.aggregate([
    { $match: { 'movements.verifiedBy': user._id } },
    { $unwind: '$movements' },
    { $match: { 'movements.verifiedBy': user._id } },
    {
      $facet: {
        total: [{ $count: 'value' }],
        recent: [
          { $sort: { 'movements.timestamp': -1 } },
          { $limit: 10 },
          {
            $project: {
              _id: 0,
              outpassId: 1,
              type: '$movements.movementType',
              time: '$movements.timestamp',
              late: '$movements.isLateReturn',
            },
          },
        ],
      },
    },
  ])
  const failures = await Failure.find({ actorId: user._id })
    .sort({ createdAt: -1 })
    .limit(5)
    .select('reason createdAt')
  const now = new Date()
  const dayStart = new Date(Math.floor((+now + 19800000) / 86400000) * 86400000 - 19800000)
  const [outside, today] = await Promise.all([
    Outpass.find({ movementStatus: 'outside' }).select('returnDate').lean(),
    Outpass.aggregate([
      { $match: { 'movements.timestamp': { $gte: dayStart } } },
      { $unwind: '$movements' },
      { $match: { 'movements.timestamp': { $gte: dayStart } } },
      { $group: { _id: '$movements.movementType', count: { $sum: 1 },
        late: { $sum: { $cond: ['$movements.isLateReturn', 1, 0] } } } },
    ]),
  ])
  const entry = today.find(row => row._id === 'entry')
  res.json({
    monitoring: {
      outside: outside.length,
      dueSoon: outside.filter(p => p.returnDate > now && p.returnDate - now <= 1800000).length,
      overdue: outside.filter(p => p.returnDate <= now).length,
      exits: today.find(row => row._id === 'exit')?.count ?? 0,
      entries: entry?.count ?? 0,
      late: entry?.late ?? 0,
    },
    count: summary.total[0]?.value ?? 0,
    recent: summary.recent,
    failures,
  })
}
