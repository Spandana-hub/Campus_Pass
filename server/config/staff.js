import { hostels } from './hostels.js'
// Fictional staff. Each warden has one assigned hostel.
const wardens = [
  ['BH1', 'Arjun Sharma', 'male'],
  ['BH2', 'Rohan Verma', 'male'],
  ['BH3', 'Vikram Rao', 'male'],
  ['BH4', 'Aditya Singh', 'male'],
  ['BH5', 'Karan Mehta', 'male'],
  ['GH1', 'Ananya Iyer', 'female'],
  ['GH2', 'Priya Nair', 'female'],
  ['GH3', 'Neha Gupta', 'female'],
]
export const staff = [
  ...wardens.map(([code, name, gender]) => ({
    role: 'warden',
    name,
    gender,
    employeeId: 'W-' + code,
    email: code.toLowerCase() + '.warden@campuspass.test',
    assignedHostels: [code],
    passwordKey: code + '_WARDEN_PASSWORD',
  })),
  {
    role: 'guard',
    name: 'Demo guard',
    employeeId: 'guard-01',
    email: 'guard@campuspass.test',
    assignedHostels: [],
    passwordKey: 'GUARD_PASSWORD',
  },
  {
    role: 'guard',
    name: 'Demo guard 2',
    employeeId: 'guard-02',
    email: 'guard2@campuspass.test',
    assignedHostels: [],
    passwordKey: 'GUARD_02_PASSWORD',
  },
]
export function validateRoster(rows) {
  for (const field of ['employeeId', 'email', 'passwordKey']) {
    if (new Set(rows.map((row) => row[field])).size !== rows.length)
      throw Error('Duplicate ' + field)
  }
  for (const row of rows) {
    if (row.role === 'guard' && !row.assignedHostels.length) continue
    if (row.role !== 'warden' || !row.assignedHostels.length)
      throw Error('Invalid staff role or hostel')
    for (const code of row.assignedHostels) {
      if (
        !Object.hasOwn(hostels, code) ||
        row.gender !== (hostels[code] === 'boys' ? 'male' : 'female')
      )
        throw Error('Invalid warden assignment for ' + code)
    }
  }
}
