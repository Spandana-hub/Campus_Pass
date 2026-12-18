import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

if (existsSync('.env')) {
  console.log(
    'Existing server/.env preserved. See README for required variables.',
  )
} else {
  const settings = readFileSync('.env.example', 'utf8').replace(
    /^(JWT_SECRET|OTP_SECRET|WARDEN_PASSWORD|GUARD_PASSWORD)=$/gm,
    (_, key) => key + '=' + randomBytes(24).toString('hex'),
  )
  writeFileSync('.env', settings, { flag: 'wx', mode: 0o600 })
  console.log(
    'Created local development settings and generated independent secrets in server/.env.',
  )
}
