import test from 'node:test'
import assert from 'node:assert/strict'
import { staff, validateRoster } from '../config/staff.js'
import { hostels } from '../config/hostels.js'

test('staff roster covers eight hostels and checks assignments', () => {
  validateRoster(staff)
  const wardens = staff.filter((row) => row.role === 'warden')
  assert.deepEqual(
    wardens.flatMap((row) => row.assignedHostels).sort(),
    Object.keys(hostels).sort(),
  )
  for (const row of wardens)
    assert.throws(
      () =>
        validateRoster([
          { ...row, gender: row.gender === 'male' ? 'female' : 'male' },
        ]),
      /Invalid warden assignment/,
    )
  assert.throws(() => validateRoster([...staff, staff[0]]), /Duplicate/)
})
