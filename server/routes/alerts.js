import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { authenticate, allow } from '../middleware/auth.js'
import { validSubscription, Subscription, vapid } from '../services/alerts.js'
import User from '../models/User.js'

const router = Router()
router.use(authenticate, allow('student', 'warden'), rateLimit({ windowMs: 60000, limit: 30 }))
function canEmail(user) {
  return process.env.CAMPUSPASS_CLOUD === '1' && user.role === 'student' &&
    user.email === process.env.CLOUD_STUDENT_EMAIL
}
router.get('/', (req, res) => res.json({
  publicKey: vapid()?.publicKey || null, canEmail: canEmail(req.user),
  emailEnabled: !!req.user.returnEmails,
}))
router.post('/email', async (req, res) => {
  if (!canEmail(req.user) || typeof req.body?.enabled !== 'boolean') return res.sendStatus(403)
  await User.updateOne({ _id: req.user._id }, { returnEmails: req.body.enabled })
  res.json({ enabled: req.body.enabled })
})
router.post('/subscribe', async (req, res) => {
  if (!vapid() || !req.body || !validSubscription(req.body))
    return res.status(400).json({ error: 'Push subscription unavailable.' })
  const { endpoint, keys } = req.body
  await Subscription.updateOne({ endpoint }, { $set: {
    userId: req.user._id, keys: { auth: keys.auth, p256dh: keys.p256dh },
    expiresAt: new Date(Date.now() + 90 * 86400000),
  } }, { upsert: true })
  res.json({ enabled: true })
})
router.post('/unsubscribe', async (req, res) => {
  if (typeof req.body?.endpoint !== 'string') return res.sendStatus(400)
  await Subscription.deleteOne({ endpoint: req.body.endpoint, userId: req.user._id })
  res.json({ enabled: false })
})
export default router
