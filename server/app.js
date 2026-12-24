import { runDeadlines } from './routes/deadlines.js'
import alerts from './routes/alerts.js'
import reports from './routes/reports.js'
import notifications from './routes/notifications.js'
import guard from './routes/guard.js'
import cookieParser from 'cookie-parser'
import passes from './routes/outpasses.js'
import auth from './routes/auth.js'
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import mongoose from 'mongoose'

import { installCloudSite } from './config/cloudSite.js'

const app = express()
app.use(helmet())
if (process.env.CAMPUSPASS_CLOUD === '1') installCloudSite(app)
app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  }),
)
app.use(express.json({ limit: '16kb' }))

app.get('/api/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1
  res
    .set('Cache-Control', 'no-store')
    .status(connected ? 200 : 503)
    .json({
      api: 'online',
      database: connected ? 'connected' : 'unavailable',
    })
})

if (process.env.CAMPUSPASS_CLOUD === '1')
  app.post('/api/jobs/deadlines', runDeadlines)

app.use(cookieParser())
app.use((req, res, next) => {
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
app.use('/api/alerts', alerts)
app.use('/api', reports)
app.use('/api/auth', auth)
app.use('/api/notifications', notifications)
app.use('/api/outpasses', passes)
app.use('/api/guard', guard)
app.use((req, res) => res.status(404).json({ error: 'Route not found' }))
app.use((error, req, res, next) => {
  if (error.code === 11000)
    return res.status(409).json({ error: 'Already registered.' })
  if (error.publicMessage)
    return res.status(error.status).json({ error: error.publicMessage })
  const status = error.status || 500
  res
    .status(status)
    .json({ error: status >= 500 ? 'Server error' : 'Invalid request' })
})

export default app
