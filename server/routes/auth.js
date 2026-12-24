import { hostels } from '../config/hostels.js'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'

import { authenticate, allow, cookie } from '../middleware/auth.js'
import * as auth from '../controllers/auth.js'
import User from '../models/User.js'

const router = Router()
const cloud = process.env.CAMPUSPASS_CLOUD === '1'
router.get('/hostels', (req, res) => res.json(hostels))
router.get('/registration-config', (req, res) =>
  res.json({
    hostels,
    domain: auth.studentDomain(),
    branches: auth.branches,
    consoleMode: process.env.EMAIL_MODE === 'console',
  }),
)
const limit = rateLimit({
  windowMs: 900000,
  limit: 40,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
})
for (const [path, handler] of Object.entries({
  register: auth.register,
  'verify-otp': auth.verify,
  'resend-otp': auth.resend,
  login: auth.login,
  'forgot-password': auth.forgot,
  'reset-password': auth.reset,
}))
  router.post('/' + path, limit, auth.emailAddress, (req, res, next) => {
    if (cloud && path !== 'login' && req.email !== process.env.CLOUD_STUDENT_EMAIL)
      return res.status(403).json({ error: 'Only the configured student can request a code.' })
    next()
  }, handler)

router.get('/me', authenticate, (req, res) => res.json(req.user))
for (const role of ['student', 'warden', 'guard'])
  router.get('/portal/' + role, authenticate, allow(role), (req, res) =>
    res.json({ role }),
  )
router.post('/logout', authenticate, async (req, res) => {
  await User.updateOne(
    { _id: req.user.id, version: req.user.version },
    { $inc: { version: 1 } },
  )
  res.app
    .get('io')
    ?.in('user:' + req.user.id)
    .disconnectSockets(true)
  res.clearCookie('session', cookie).json({ message: 'Signed out.' })
})
export default router
