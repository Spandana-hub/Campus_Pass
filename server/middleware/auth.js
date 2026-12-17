import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import { check } from '../services/otp.js'

export const cookie = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
}

export async function authenticate(req, res, next) {
  let payload
  try {
    payload = jwt.verify(req.cookies.session, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    })
  } catch {
    check(false, 'Please sign in.', 401)
  }
  req.user = await User.findOne({
    _id: payload.sub,
    version: payload.version,
    isEmailVerified: true,
  })
  check(req.user, 'Please sign in again.', 401)
  next()
}

export const allow = (role) => (req, res, next) => {
  check(req.user.role === role, 'Access denied.', 403)
  next()
}
