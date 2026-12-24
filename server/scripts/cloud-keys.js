import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import bcrypt from 'bcryptjs'
import { staff } from '../config/staff.js'

const folder = join(homedir(), '.campuspass-cloud')
mkdirSync(folder, { mode: 0o700 })
const hashes = {}
const credentials = []
for (const row of staff) {
  const password = randomBytes(20).toString('base64url')
  hashes[row.employeeId] = await bcrypt.hash(password, 12)
  credentials.push(row.email + ' ' + password)
}
const options = { mode: 0o600, flag: 'wx' }
writeFileSync(join(folder, 'staff.txt'), credentials.join('\n'), options)
writeFileSync(join(folder, 'render.env'), [
  'CLOUD_JWT_SECRET=' + randomBytes(32).toString('hex'),
  'CLOUD_OTP_SECRET=' + randomBytes(32).toString('hex'),
  'CLOUD_STAFF_HASHES=' + JSON.stringify(hashes),
].join('\n'), options)
console.log('Private credentials saved outside the repository in', folder)
