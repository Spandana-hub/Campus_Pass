import User from '../models/User.js'
import { staff, validateRoster } from './staff.js'

export async function provisionStaff() {
  validateRoster(staff)
  const hashes = JSON.parse(process.env.CLOUD_STAFF_HASHES || '{}')
  const values = staff.map(row => hashes[row.employeeId])
  if (new Set(values).size !== staff.length ||
      !values.every(hash => /^\$2b\$12\$[./A-Za-z0-9]{53}$/.test(hash)))
    throw Error('Expected one bcrypt hash per staff account')
  for (const { name, email, role, employeeId, assignedHostels } of staff) {
    const account = await User.findOneAndUpdate({ email }, {
      $setOnInsert: { name, email, role, employeeId, assignedHostels,
        isEmailVerified: true, passwordHash: hashes[employeeId] },
    }, { upsert: true, returnDocument: 'after', runValidators: true })
    if (account.role !== role || account.employeeId !== employeeId ||
        account.assignedHostels.join() !== assignedHostels.join())
      throw Error('Cloud staff assignment mismatch')
  }
}
