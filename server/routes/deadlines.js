import { timingSafeEqual } from 'node:crypto'
import { checkDeadlines } from '../services/deadlines.js'

// External scheduler for sleeping hosts. This route cannot set a time or a recipient.
export async function runDeadlines(req, res) {
  const key = process.env.DEADLINE_JOB_KEY
  if (!key || key.length < 32) return res.sendStatus(404)
  const supplied = Buffer.from(req.get('authorization') || '')
  const expected = Buffer.from('Bearer ' + key)
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
    return res.sendStatus(403)
  await checkDeadlines(req.app)
  res.sendStatus(204)
}
