import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import { check } from '../services/otp.js'

export const cookie = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production' || process.env.CLIENT_URL?.startsWith('https://') === true,
  path: '/',
}

export async function sessionUser(token) {
  let payload
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    })
  } catch {
    check(false, 'Please sign in.', 401)
  }
  const user = await User.findOne({
    _id: payload.sub,
    version: payload.version,
    isEmailVerified: true,
  })
  check(user, 'Please sign in again.', 401)
  return { user, expires: payload.exp * 1000 }
}
export async function authenticate(req, res, next) {
  req.user = (await sessionUser(req.cookies.session)).user
  next()
}

export const allow = (role) => (req, res, next) => {
  check(req.user.role === role, 'Access denied.', 403)
  next()
}
