import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import { authenticate, allow, cookie } from '../middleware/auth.js'
import * as auth from '../controllers/auth.js'
import User from '../models/User.js'

const router = Router()
router.use(cookieParser())
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (
    req.method !== 'GET' &&
    (req.headers.origin !==
      (process.env.CLIENT_URL || 'http://localhost:5173') ||
      !req.is('application/json') ||
      req.get('X-CampusPass') !== '1')
  )
    return res.status(403).json({ error: 'Invalid request origin or headers.' })
  next()
})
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
  router.post('/' + path, limit, auth.emailAddress, handler)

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
  res.clearCookie('session', cookie).json({ message: 'Signed out.' })
})
export default router
