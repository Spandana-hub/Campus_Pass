import { rateLimit } from 'express-rate-limit'
import { generate } from '../controllers/gate.js'
import { Router } from 'express'
import { authenticate, allow } from '../middleware/auth.js'
import { list, detail, submit, decide } from '../controllers/outpasses.js'
const router = Router()
router.use(authenticate, (req, res, next) =>
  req.user.role === 'guard'
    ? res.status(403).json({ error: 'Access denied.' })
    : next(),
)
router.get('/', list)
router.post('/', allow('student'), submit)
router.get('/:id', detail)
router.patch('/:id/status', allow('warden'), decide)
router.post(
  '/:id/qr',
  allow('student'),
  rateLimit({
    windowMs: 60000,
    limit: 12,
    keyGenerator: (req) => req.user.id,
    message: { error: 'Please wait before generating another code.' },
  }),
  generate,
)
export default router
