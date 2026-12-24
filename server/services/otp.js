import { randomInt, createHmac } from 'node:crypto'
import { sendCloudCode } from './cloudMail.js'
import nodemailer from 'nodemailer'
import OTP from '../models/OTP.js'

export function check(condition, message, status = 400) {
  if (!condition)
    throw Object.assign(new Error(message), { status, publicMessage: message })
}

export function validateConfig() {
  const { JWT_SECRET, OTP_SECRET, EMAIL_MODE, NODE_ENV, SMTP_HOST, SMTP_FROM } =
    process.env
  if (process.env.CAMPUSPASS_CLOUD === '1') {
    if (NODE_ENV !== 'production' || EMAIL_MODE !== 'brevo-api' ||
        !process.env.BREVO_API_KEY || !process.env.BREVO_SENDER ||
        !process.env.CLOUD_STUDENT_EMAIL || !OTP_SECRET || OTP_SECRET === JWT_SECRET)
      throw Error('Incomplete cloud mail settings')
    return
  }
  if (
    !['console', 'smtp', 'restricted'].includes(EMAIL_MODE) ||
    (EMAIL_MODE === 'restricted' &&
      ((NODE_ENV !== 'development' && NODE_ENV !== 'test') ||
        !/^(iib|iec|iit)[0-9]{7}@iiita[.]ac[.]in$/i.test(
          process.env.OTP_TEST_EMAIL?.trim() ?? '',
        ))) ||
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

export function channel(email) {
  const mode = process.env.EMAIL_MODE
  if (mode !== 'restricted') return mode
  return email.trim().toLowerCase() ===
    process.env.OTP_TEST_EMAIL?.trim().toLowerCase()
    ? 'smtp'
    : 'console'
}

export function brevoTransport() {
  const { SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env
  check(
    SMTP_USER?.trim() &&
      SMTP_PASS?.trim() &&
      /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(SMTP_FROM ?? ''),
    'Brevo setup incomplete. Configure SMTP login, key and verified sender in server/.env.',
    503,
  )
  return nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    requireTLS: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  })
}

function digest(email, purpose, code) {
  return createHmac('sha256', process.env.OTP_SECRET)
    .update(JSON.stringify([email, purpose, channel(email), code]))
    .digest('hex')
}

export async function issue(email, purpose, registration) {
  validateConfig()
  const cloud = process.env.CAMPUSPASS_CLOUD === '1'
  if (cloud) check(email === process.env.CLOUD_STUDENT_EMAIL, 'Account unavailable.', 403)
  const restricted =
    process.env.EMAIL_MODE === 'restricted' && channel(email) === 'smtp'
  const transport = restricted ? brevoTransport() : null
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
  if (channel(email) === 'console') {
    console.info('Development OTP', email, purpose, code)
    return
  }
  if (cloud) {
    try {
      await sendCloudCode(email, purpose, code)
      return
    } catch {
      await OTP.deleteOne({ email, purpose, otpHash })
      check(false, 'Email delivery failed. Try again later.', 503)
    }
  }
  const port = Number(env.SMTP_PORT || 587)
  const mail =
    transport ??
    nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: true,
      auth: env.SMTP_USER
        ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
        : undefined,
    })
  // Restricted delivery uses only the configured recipient for both SMTP and message headers.
  const recipient = restricted ? env.OTP_TEST_EMAIL.trim().toLowerCase() : email
  try {
    const result = await mail.sendMail({
      from: restricted
        ? { name: 'CampusPass Demo', address: env.SMTP_FROM }
        : env.SMTP_FROM,
      to: recipient,
      ...(restricted
        ? { envelope: { from: env.SMTP_FROM, to: [recipient] } }
        : {}),
      subject:
        purpose === 'reset'
          ? 'CampusPass demo password reset'
          : 'CampusPass demo registration',
      text:
        'Your CampusPass demo code is ' +
        code +
        '. It expires in five minutes. Do not share it. If you did not request this code, ignore this message.',
    })
    if (!result.accepted?.length) throw Error()
  } catch {
    await OTP.deleteOne({ email, purpose, otpHash })
    check(
      false,
      'Email delivery failed. Check the SMTP settings and request a new code.',
      503,
    )
  }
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
