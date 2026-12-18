import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { authenticate, allow } from '../middleware/auth.js'
import { verify, summary } from '../controllers/gate.js'
const router = Router()
router.use(authenticate, allow('guard'))
router.get('/summary', summary)
router.post(
  '/verify-qr',
  rateLimit({
    limit: 90,
    windowMs: 60000,
    message: { error: 'Please wait before scanning again.' },
  }),
  verify,
)
export default router
