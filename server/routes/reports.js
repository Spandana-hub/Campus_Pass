import { Router } from 'express'
import { authenticate, allow } from '../middleware/auth.js'
import { overview, history } from '../controllers/reports.js'
const router = Router()
router.get('/analytics/overview', authenticate, allow('warden'), overview)
router.get('/movements', authenticate, history(false))
router.get('/audit-logs', authenticate, allow('warden'), history(true))
export default router
