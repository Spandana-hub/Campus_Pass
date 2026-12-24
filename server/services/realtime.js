import { validProxy } from '../config/cloudSite.js'
import { Server } from 'socket.io'
import cookieParser from 'cookie-parser'
import { sessionUser } from '../middleware/auth.js'
import { retryPending } from './notifications.js'

export function attachRealtime(server, app) {
  const origin = process.env.CLIENT_URL || 'http://localhost:5173'
  const io = new Server(server, {
    cors: { origin, credentials: true },
    allowRequest: (req, done) => done(null,
      (process.env.CAMPUSPASS_CLOUD !== '1' || validProxy(req, origin)) &&
      (req.headers.origin === origin ||
      (!req.headers.origin && req.method === 'GET' && req.headers.host === new URL(origin).host &&
       req.headers['sec-fetch-site'] === 'same-origin'))),
  })
  app.set('io', io)
  io.engine.use(cookieParser())
  io.use(async (socket, next) => {
    try {
      const { user, expires } = await sessionUser(
        socket.request.cookies.session,
      )
      socket.data = {
        id: user.id,
        role: user.role,
        hostels: user.assignedHostels,
        expires,
      }
      next()
    } catch {
      next(new Error('Sign in required'))
    }
  })
  io.on('connection', (socket) => {
    const { id, role, hostels, expires } = socket.data
    socket.join('user:' + id)
    if (role === 'warden')
      for (const hostel of hostels) socket.join('hostel:' + hostel)
    const timer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, expires - Date.now()),
    )
    socket.once('disconnect', () => clearTimeout(timer))
  })
  const retry = setInterval(
    () =>
      retryPending(app).catch(() =>
        console.warn('Notification retry deferred.'),
      ),
    30000,
  )
  retry.unref()
  server.once('close', () => clearInterval(retry))
  return io
}
