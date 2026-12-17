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
export default router
