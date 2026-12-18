import Outpass from '../models/Outpass.js'
import { check } from '../services/otp.js'

const dayMs = 86400000
const dayKey = (value) =>
  new Date(+value + 330 * 60000).toISOString().slice(0, 10)
const empty = () => ({
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
  revoked: 0,
})
function scope(user) {
  return user.role === 'student'
    ? { studentId: user._id }
    : { hostel: { $in: user.assignedHostels } }
}

export async function overview({ user }, res) {
  const now = new Date()
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: dayKey(now - (6 - i) * dayMs),
    exit: 0,
    entry: 0,
  }))
  const totals = empty()
  const hostels = new Map(user.assignedHostels.map((h) => [h, empty()]))
  const outside = [],
    returned = new Set()
  const passes = await Outpass.find(scope(user))
    .select(
      'status hostel studentId movements movementStatus returnDate outpassId actualExitTime',
    )
    .populate('studentId', 'name enrollmentNumber')
    .lean()
  for (const p of passes) {
    for (const counts of [totals, hostels.get(p.hostel)]) {
      counts.total++
      counts[p.status]++
    }
    if (p.movementStatus === 'outside')
      outside.push({
        id: p.outpassId,
        name: p.studentId?.name,
        enrollment: p.studentId?.enrollmentNumber,
        hostel: p.hostel,
        exit: p.actualExitTime,
        due: p.returnDate,
        overdue: p.returnDate < now,
      })
    if (p.movementStatus === 'returned' && p.studentId)
      returned.add(String(p.studentId._id))
    for (const movement of p.movements) {
      const day = days.find((d) => d.date === dayKey(movement.timestamp))
      if (day) day[movement.movementType]++
    }
  }
  for (const p of passes)
    if (p.movementStatus === 'outside')
      returned.delete(String(p.studentId?._id))
  outside.sort((a, b) => a.due - b.due)
  const decided = totals.approved + totals.rejected
  res.json({
    totals,
    decided,
    approvalRate: decided
      ? Math.round((totals.approved * 1000) / decided) / 10
      : null,
    outside,
    overdue: outside.filter((p) => p.overdue).length,
    returned: returned.size,
    days,
    hostels: Array.from(hostels, ([hostel, counts]) => ({ hostel, ...counts })),
  })
}

function date(value) {
  check(/^\d{4}-\d\d-\d\d$/.test(value), 'Invalid date.')
  const result = new Date(value + 'T00:00:00+05:30')
  check(Number.isFinite(+result) && dayKey(result) === value, 'Invalid date.')
  return result
}
function lookup(field, as) {
  return [
    {
      $lookup: {
        from: 'users',
        localField: field,
        foreignField: '_id',
        as,
        pipeline: [
          { $project: { name: 1, enrollmentNumber: 1, employeeId: 1 } },
        ],
      },
    },
    { $unwind: { path: '$' + as, preserveNullAndEmptyArrays: true } },
  ]
}

export function history(audit) {
  return async ({ user, query: q }, res) => {
    check(user.role !== 'guard', 'Access denied.', 403)
    for (const value of Object.values(q))
      check(typeof value === 'string' && value.length <= 100, 'Invalid filter.')
    const page = Number(q.page || 1)
    check(
      Number.isSafeInteger(page) && page > 0 && page <= 1000000,
      'Invalid page.',
    )
    const match = scope(user)
    if (q.hostel) {
      check(
        user.role === 'warden' && user.assignedHostels.includes(q.hostel),
        'Access denied.',
        403,
      )
      match.hostel = q.hostel
    }
    if (q.id) match.outpassId = q.id.trim().toUpperCase()
    const filter = {}
    if (q.from || q.to) {
      filter.time = {}
      if (q.from) filter.time.$gte = date(q.from)
      if (q.to) filter.time.$lt = new Date(+date(q.to) + dayMs)
      if (q.from && q.to)
        check(
          filter.time.$gte < filter.time.$lt,
          'End date must follow start date.',
        )
    }
    if (q.action) filter.action = q.action
    const pipeline = [
      { $match: match },
      {
        $project: {
          hostel: 1,
          outpassId: 1,
          studentId: 1,
          movements: 1,
          audit: 1,
        },
      },
    ]
    // Only failures linked to an authorized outpass can enter the activity feed.
    if (audit)
      pipeline.push(
        {
          $lookup: {
            from: 'gatefailures',
            localField: 'outpassId',
            foreignField: 'resourceId',
            as: 'failures',
          },
        },
        { $set: { events: { $concatArrays: ['$audit', '$failures'] } } },
      )
    else pipeline.push({ $set: { events: '$movements' } })
    pipeline.push(
      { $unwind: { path: '$events', includeArrayIndex: 'position' } },
      {
        $project: {
          position: 1,
          hostel: 1,
          outpassId: 1,
          studentId: 1,
          time: audit ? '$events.createdAt' : '$events.timestamp',
          actorId: audit ? '$events.actorId' : '$events.verifiedBy',
          action: audit ? '$events.action' : '$events.movementType',
          ...(audit
            ? {
                role: '$events.actorRole',
                outcome: '$events.outcome',
                reason: '$events.reason',
              }
            : { late: '$events.isLateReturn' }),
        },
      },
      { $match: filter },
      ...lookup('studentId', 'student'),
    )
    if (user.role === 'warden') pipeline.push(...lookup('actorId', 'actor'))
    if (q.search?.trim()) {
      const pattern = new RegExp(
        q.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      )
      const fields = [
        'student.name',
        'student.enrollmentNumber',
        'outpassId',
        ...(audit
          ? ['actor.name', 'actor.employeeId', 'actor.enrollmentNumber']
          : []),
      ]
      pipeline.push({
        $match: { $or: fields.map((field) => ({ [field]: pattern })) },
      })
    }
    pipeline.push(
      { $sort: { time: -1, _id: -1, position: -1 } },
      {
        $facet: {
          count: [{ $count: 'total' }],
          rows: [
            { $skip: (page - 1) * 10 },
            { $limit: 10 },
            {
              $project: {
                _id: 0,
                studentId: 0,
                actorId: 0,
                position: 0,
                'student._id': 0,
                'actor._id': 0,
              },
            },
          ],
        },
      },
    )
    const [result] = await Outpass.aggregate(pipeline)
    res.json({ page, total: result.count[0]?.total ?? 0, rows: result.rows })
  }
}
