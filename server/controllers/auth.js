import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import OTP from '../models/OTP.js'
import { check, issue, consume } from '../services/otp.js'
import { cookie } from '../middleware/auth.js'

function field(value, max = 80) {
  check(
    typeof value === 'string' && value.trim() && value.length <= max,
    'Missing or invalid field.',
  )
  return value.trim()
}

export function emailAddress(req, res, next) {
  req.email = field(req.body?.email, 254).toLowerCase()
  check(
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(req.email),
    'Invalid email.',
  )
  next()
}

function password(body) {
  const value = body.password
  check(
    typeof value === 'string' &&
      value.length >= 10 &&
      Buffer.byteLength(value) <= 72,
    'Use at least 10 characters and at most 72 bytes.',
  )
  check(value === body.confirmPassword, 'Passwords must match.')
  return value
}

export async function register({ email, body }, res) {
  const domain = process.env.EMAIL_DOMAIN?.toLowerCase()
  check(
    !domain || email.endsWith('@' + domain),
    'Use your college email address.',
  )
  const enrollmentNumber = field(body.enrollmentNumber, 32).toUpperCase()
  check(/^[A-Z0-9-]+$/.test(enrollmentNumber), 'Invalid enrollment number.')
  check(
    !(await User.exists({ $or: [{ email }, { enrollmentNumber }] })),
    'Email or enrollment already registered.',
    409,
  )
  const registration = {
    name: field(body.name),
    enrollmentNumber,
    hostel: field(body.hostel),
    roomNumber: field(body.roomNumber, 16),
    passwordHash: await bcrypt.hash(password(body), 12),
  }
  await issue(email, 'verify', registration)
  res.status(202).json({ message: 'Enter your verification code.' })
}

export async function resend({ email }, res) {
  const pending = await OTP.findOne({
    email,
    purpose: 'verify',
    expiresAt: { $gt: new Date() },
  })
  check(pending, 'Please register again to start verification.')
  await issue(email, 'verify', pending.registration)
  res.json({ message: 'New code sent.' })
}

export async function verify({ email, body }, res) {
  const { registration } = await consume(email, 'verify', body.code)
  await User.create({
    ...registration,
    email,
    role: 'student',
    isEmailVerified: true,
  })
  res.status(201).json({ message: 'Email verified. Sign in to continue.' })
}

export async function forgot({ email }, res) {
  if (await User.exists({ email, isEmailVerified: true })) {
    try {
      await issue(email, 'reset')
    } catch (err) {
      if (err.status !== 429) throw err
    }
  }
  res.json({
    message:
      'If registered, a code will arrive. Allow one minute between requests.',
  })
}

export async function reset({ email, body }, res) {
  const value = password(body)
  await consume(email, 'reset', body.code)
  const changed = await User.findOneAndUpdate(
    { email, isEmailVerified: true },
    { passwordHash: await bcrypt.hash(value, 12), $inc: { version: 1 } },
  )
  if (changed)
    res.app
      .get('io')
      ?.in('user:' + changed.id)
      .disconnectSockets(true)
  res
    .clearCookie('session', cookie)
    .json({ message: 'Password updated. Sign in again.' })
}

export async function login({ email, body }, res) {
  const user = await User.findOne({ email, isEmailVerified: true }).select(
    '+passwordHash',
  )
  check(
    user &&
      typeof body.password === 'string' &&
      Buffer.byteLength(body.password) <= 72 &&
      (await bcrypt.compare(body.password, user.passwordHash)) &&
      user.role === body.role,
    'Check your portal, email and password.',
    401,
  )
  const token = jwt.sign({ version: user.version }, process.env.JWT_SECRET, {
    subject: user.id,
    expiresIn: '8h',
  })
  res
    .cookie('session', token, { ...cookie, maxAge: 28800000 })
    .json({ role: user.role })
}
