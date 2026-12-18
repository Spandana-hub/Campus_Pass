import 'dotenv/config'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import User from '../models/User.js'
import { staff, validateRoster } from '../config/staff.js'
if (process.env.NODE_ENV !== 'development') throw Error('Development only')
validateRoster(staff)
await mongoose.connect(process.env.MONGO_URI, {
  serverSelectionTimeoutMS: 5000,
})
try {
  await User.init()
  for (const { passwordKey, gender, ...account } of staff) {
    const { email, employeeId, role, assignedHostels } = account
    const existing = await User.findOne({ $or: [{ email }, { employeeId }] })
    if (existing) {
      if (
        existing.email !== email ||
        existing.employeeId !== employeeId ||
        existing.role !== role ||
        existing.assignedHostels.join(',') !== assignedHostels.join(',')
      )
        throw Error(
          'Conflicting account for ' + email + '. Existing record preserved.',
        )
      console.log('Preserved', email)
      continue
    }
    let password = process.env[passwordKey]
    if (!password) {
      password = randomBytes(24).toString('hex')
      appendFileSync(
        '.env',
        '\n# ' + email + '\n' + passwordKey + '=' + password + '\n',
        { mode: 0o600 },
      )
    }
    if (password.length < 12 || Buffer.byteLength(password) > 72)
      throw Error('Check password length for ' + passwordKey)
    await User.create({
      ...account,
      passwordHash: await bcrypt.hash(password, 12),
      isEmailVerified: true,
    })
    console.log('Created', email, 'using', passwordKey)
  }
} finally {
  await mongoose.disconnect()
}
