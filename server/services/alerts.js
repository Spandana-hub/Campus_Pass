import { sendNotification } from 'web-push'
import mongoose from 'mongoose'
import { sendCloudReminder } from './cloudMail.js'

export const pushTransport = { sendNotification }

export const Subscription = mongoose.model('PushSubscription', new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  keys: { p256dh: String, auth: String },
  expiresAt: { type: Date, expires: 0 },
}))

export function vapid() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null
}

export function validSubscription({ endpoint, keys } = {}) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !URL.canParse(endpoint)) return false
  const url = new URL(endpoint)
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(url.hostname) &&
    typeof keys?.auth === 'string' && /^[\w-]{22}$/.test(keys.auth) &&
    typeof keys.p256dh === 'string' && /^[\w-]{87}$/.test(keys.p256dh)
}

export async function sendAlerts(user, type, message) {
  const jobs = []
  const options = vapid()
  if (options) {
    const subs = await Subscription.find({ userId: user._id, expiresAt: { $gt: new Date() } }).lean()
    for (const sub of subs) {
      if (!validSubscription(sub)) continue
      jobs.push(pushTransport.sendNotification({ endpoint: sub.endpoint, keys: sub.keys },
        JSON.stringify({ body: message }), {
          vapidDetails: options, TTL: type.startsWith('reminder_') ? 60 : 300, timeout: 8000,
        }).catch(async error => {
          if ([404, 410].includes(error.statusCode)) await Subscription.deleteOne({ _id: sub._id })
          else throw error
        }))
    }
  }
  if (process.env.CAMPUSPASS_CLOUD === '1' && user.role === 'student' &&
      user.email === process.env.CLOUD_STUDENT_EMAIL && user.returnEmails &&
      (type.startsWith('reminder_') || type === 'overdue'))
    jobs.push(sendCloudReminder(user.email, message))
  const results = await Promise.allSettled(jobs)
  if (results.some(r => r.status === 'rejected')) console.warn('Optional alert delivery failed.')
}
