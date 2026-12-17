import 'dotenv/config'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import User from '../models/User.js'

if (process.env.NODE_ENV !== 'development') throw new Error('Development only')
await mongoose.connect(process.env.MONGO_URI)
try {
  await User.init()
  for (const role of ['warden', 'guard']) {
    const password = process.env[role.toUpperCase() + '_PASSWORD']
    if (!password || password.length < 12 || Buffer.byteLength(password) > 72)
      throw new Error('Set both staff passwords in .env (12–72 bytes)')
    const email = role + '@campuspass.test'
    if (await User.exists({ email })) continue
    await User.create({
      role,
      email,
      employeeId: role + '-01',
      name: 'Demo ' + role,
      assignedHostels: role === 'warden' ? ['Hostel A'] : [],
      passwordHash: await bcrypt.hash(password, 12),
      isEmailVerified: true,
    })
    console.log('Created', email)
  }
} finally {
  await mongoose.disconnect()
}
