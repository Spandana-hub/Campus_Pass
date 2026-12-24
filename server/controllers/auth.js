import { hostels } from '../config/hostels.js'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import OTP from '../models/OTP.js'
import { check, issue, consume, channel } from '../services/otp.js'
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

function deliveryHint(email) {
  return channel(email) === 'console'
    ? 'Development mode — find the six-digit code in the backend terminal. No email is sent.'
    : 'Check your email for the six-digit code.'
}
export function studentDomain() {
  return process.env.EMAIL_DOMAIN?.trim().toLowerCase() || 'iiita.ac.in'
}
export const branches = { IIB: 'IT-BI', IEC: 'ECE', IIT: 'IT' }
export function checkStudentEmail(email, enrollment) {
  const [local, domain] = email.split('@')
  check(
    domain === studentDomain(),
    'Use an address ending in @' + studentDomain() + '.',
  )
  check(
    Object.hasOwn(branches, local.slice(0, 3).toUpperCase()) &&
      /^[a-z]{3}[0-9]{7}$/.test(local),
    'Invalid student email format.',
  )
  if (enrollment !== undefined)
    check(
      enrollment === local.toUpperCase(),
      'Email must match the enrollment number.',
    )
}
export async function register({ email, body }, res) {
  checkStudentEmail(email)
  const enrollmentNumber = field(body.enrollmentNumber, 32).toUpperCase()
  checkStudentEmail(email, enrollmentNumber)
  check(
    !(await User.exists({ $or: [{ email }, { enrollmentNumber }] })),
    'Email or enrollment already registered.',
    409,
  )
  const hostel = field(body.hostel).toUpperCase()
  check(Object.hasOwn(hostels, hostel), 'Choose a listed hostel.')
  check(
    !email.endsWith('@campuspass.test'),
    'This domain is reserved for staff demos.',
  )
  const registration = {
    name: field(body.name),
    enrollmentNumber,
    hostel,
    roomNumber: field(body.roomNumber, 16),
    passwordHash: await bcrypt.hash(password(body), 12),
  }
  await issue(email, 'verify', registration)
  res.status(202).json({ message: deliveryHint(email) })
}

export async function resend({ email }, res) {
  checkStudentEmail(email)
  const pending = await OTP.findOne({
    email,
    purpose: 'verify',
    expiresAt: { $gt: new Date() },
  })
  check(pending, 'Please register again to start verification.')
  checkStudentEmail(email, pending.registration.enrollmentNumber)
  await issue(email, 'verify', pending.registration)
  res.json({ message: deliveryHint(email) })
}

export async function verify({ email, body }, res) {
  checkStudentEmail(email)
  const { registration } = await consume(email, 'verify', body.code)
  checkStudentEmail(email, registration.enrollmentNumber)
  await User.create({
    ...registration,
    email,
    role: 'student',
    isEmailVerified: true,
  })
  res
    .status(201)
    .json({ message: 'Registration complete. Sign in to continue.' })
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
      'If your account exists, use the latest code. ' + deliveryHint(email),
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
  if (process.env.CAMPUSPASS_CLOUD === '1')
    check(email === process.env.CLOUD_STUDENT_EMAIL || email.endsWith('@campuspass.test'),
      'Check your portal, email and password.', 401)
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
