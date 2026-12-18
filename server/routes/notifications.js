import { Router } from 'express'
import mongoose from 'mongoose'
import { authenticate } from '../middleware/auth.js'
import Notification from '../models/Notification.js'
import { check } from '../services/otp.js'

const router = Router()
router.use(authenticate)
router.get('/', async ({ user }, res) => {
  res.json(
    await Notification.find({ userId: user._id })
      .sort({ createdAt: -1, _id: -1 })
      .select('-userId -__v')
      .lean(),
  )
})
router.patch(['/read-all', '/:id/read'], async ({ user, params }, res) => {
  const filter = { userId: user._id }
  if (params.id) {
    check(mongoose.isObjectIdOrHexString(params.id), 'Invalid notification ID.')
    filter._id = params.id
  }
  const result = await Notification.updateMany(filter, {
    $set: { isRead: true },
  })
  check(!params.id || result.matchedCount, 'Notification not found.', 404)
  res.app
    .get('io')
    ?.to('user:' + user.id)
    .emit('notification:read')
  res.json({ updated: result.modifiedCount })
})
export default router
