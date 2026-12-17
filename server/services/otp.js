import { randomInt, createHmac } from 'node:crypto'
import nodemailer from 'nodemailer'
import OTP from '../models/OTP.js'

export function check(condition, message, status = 400) {
  if (!condition)
    throw Object.assign(new Error(message), { status, publicMessage: message })
}

export function validateConfig() {
  const { JWT_SECRET, OTP_SECRET, EMAIL_MODE, NODE_ENV, SMTP_HOST, SMTP_FROM } =
    process.env
  if (
    !['console', 'smtp'].includes(EMAIL_MODE) ||
    (NODE_ENV === 'production' && EMAIL_MODE !== 'smtp') ||
    (EMAIL_MODE === 'smtp' && (!SMTP_HOST || !SMTP_FROM)) ||
    !(
      JWT_SECRET?.length >= 32 &&
      OTP_SECRET?.length >= 32 &&
      JWT_SECRET !== OTP_SECRET
    )
  )
    throw new Error(
      'Check email mode and independent JWT and OTP secrets in server/.env',
    )
}

function digest(email, purpose, code) {
  return createHmac('sha256', process.env.OTP_SECRET)
    .update(JSON.stringify([email, purpose, code]))
    .digest('hex')
}

export async function issue(email, purpose, registration) {
  validateConfig()
  const code = String(randomInt(100000, 1000000))
  const otpHash = digest(email, purpose, code)
  const cooldown = 'Wait one minute before requesting another code.'
  try {
    await OTP.findOneAndUpdate(
      { email, purpose, createdAt: { $lte: new Date(Date.now() - 60000) } },
      {
        $set: {
          otpHash,
          attempts: 0,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 300000),
          registration,
        },
      },
      { upsert: true },
    )
  } catch (err) {
    check(err.code !== 11000, cooldown, 429)
    throw err
  }
  const env = process.env
  if (env.EMAIL_MODE === 'console') {
    console.info('Development OTP', email, purpose, code)
    return
  }
  const port = Number(env.SMTP_PORT || 587)
  const mail = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: env.SMTP_USER
      ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
      : undefined,
  })
  await mail.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: 'CampusPass ' + purpose,
    text: 'Your code is ' + code + '. It expires in five minutes.',
  })
}

export async function consume(email, purpose, code) {
  check(typeof code === 'string' && /^\d{6}$/.test(code), 'Enter six digits.')
  const filter = {
    email,
    purpose,
    expiresAt: { $gt: new Date() },
    attempts: { $lt: 5 },
  }
  const otpHash = digest(email, purpose, code)
  const record = await OTP.findOneAndDelete({ ...filter, otpHash })
  if (!record) {
    await OTP.updateOne(
      { ...filter, otpHash: { $ne: otpHash } },
      { $inc: { attempts: 1 } },
    )
    check(
      false,
      'Invalid or expired code. Request a new code after five attempts.',
    )
  }
  return record
}
