import express from 'express'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { rateLimit } from 'express-rate-limit'

export function validProxy(req, origin) {
  return req.headers.host === new URL(origin).host &&
    req.headers['x-forwarded-proto'] === 'https'
}

export function installCloudSite(app) {
  const root = new URL('../../client/dist-cloud/', import.meta.url)
  const html = readFileSync(new URL('index.html', root), 'utf8')
  const origin = process.env.CLIENT_URL
  // Only deploy behind a single trusted ingress that overwrites forwarded headers.
  app.set('trust proxy', 1)
  app.use((req, res, next) => {
    if (req.path === '/api/health' && req.method === 'GET') return next()
    if (!validProxy(req, origin) || (req.headers.origin && req.headers.origin !== origin))
      return res.sendStatus(403)
    next()
  })
  app.get(['/sw.js', '/manifest.webmanifest'], express.static(fileURLToPath(root), { maxAge: 0 }))
  app.use('/assets', express.static(fileURLToPath(new URL('assets/', root)), {
    immutable: true, maxAge: '1y', fallthrough: false,
  }))
  app.get(/^(?!\/api(?:\/|$)).*/i, (_, res) =>
    res.set('Cache-Control', 'no-store').type('html').send(html))
  app.use('/api', rateLimit({
    windowMs: 60000, limit: 180, standardHeaders: true, legacyHeaders: false,
    skip: req => req.path === '/health',
    message: { error: 'Please slow down and retry in a minute.' },
  }))
}
