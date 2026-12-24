import 'dotenv/config'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import express from 'express'
import mongoose from 'mongoose'
import QRCode from 'qrcode'
import { validateConfig, channel } from '../services/otp.js'

const windowsPath = 'C:/Program Files/Tailscale/tailscale.exe'
const cli = existsSync(windowsPath) ? windowsPath : 'tailscale'
let status
try {
  status = JSON.parse(execFileSync(cli, ['status', '--json'], { encoding: 'utf8' }))
} catch {
  throw Error('Install Tailscale and sign in on this PC, then retry.')
}
const name = status.Self?.DNSName?.replace(/[.]$/, '')
const owner = status.User?.[status.Self?.UserID]?.LoginName
if (status.BackendState !== 'Running' || !owner || !/^[a-z0-9.-]+[.]ts[.]net$/i.test(name))
  throw Error('Connect this PC to Tailscale with your personal account and enable MagicDNS.')
validateConfig()
if (!process.env.MONGO_URI || process.env.EMAIL_MODE !== 'restricted' ||
    channel(process.env.OTP_TEST_EMAIL) !== 'smtp')
  throw Error('Use the main database and restricted Brevo configuration in server/.env.')

const origin = 'https://' + name + ':8443'
process.env.CLIENT_URL = origin
const { default: app } = await import('../app.js')
const { attachRealtime } = await import('../services/realtime.js')
const site = express()
const dist = resolve('../client/dist')
const html = readFileSync(resolve(dist, 'index.html'), 'utf8')

// Serve strips client-supplied identity headers. Only accept the local proxy.
function ownerOnly(req, res, next) {
  if (req.socket.remoteAddress !== '127.0.0.1' ||
      req.headers['tailscale-user-login'] !== owner) {
    res.writeHead(403)
    return res.end('Use the same personal Tailscale account as the PC.')
  }
  next()
}
site.use(ownerOnly)
site.get(['/sw.js', '/manifest.webmanifest'], express.static(dist))
site.use('/assets', express.static(resolve(dist, 'assets'), { fallthrough: false }))
site.get(/^(?!\/api(?:\/|$)).*/, (_, res) => res.type('html').send(html))
site.use(app)
const server = createServer(site)
const io = attachRealtime(server, app)
io.engine.use(ownerOnly)
await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 })
server.listen(0, '127.0.0.1', async () => {
  const target = 'http://127.0.0.1:' + server.address().port
  const proxy = spawn(cli, ['serve', '--https=8443', target], { stdio: 'inherit' })
  proxy.once('exit', async code => {
    await io.close()
    await mongoose.disconnect()
    process.exitCode = code ?? 0
  })
  process.once('SIGTERM', () => proxy.kill())
  console.log('After Serve confirms HTTPS, open on phone and PC:', origin)
  console.log(await QRCode.toString(origin, { type: 'terminal', small: true }))
})
