import { existsSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import mongoose from 'mongoose'

const connection = mongoose.createConnection(
  'mongodb://127.0.0.1:27017/campuspass',
  { serverSelectionTimeoutMS: 1500 },
)
let ready = false
try {
  await connection.asPromise()
  await connection.db.command({ ping: 1 })
  ready = true
} catch {
  console.log('No MongoDB response on localhost port 27017.')
} finally {
  await connection.close()
}

if (ready) {
  console.log(
    'MongoDB is already running on port 27017. Continue with the API.',
  )
} else {
  const local = resolve('../.mongodb/mongod.exe')
  const data = resolve('../.mongodb/data')
  mkdirSync(data, { recursive: true })
  const db = spawn(
    process.platform === 'win32' && existsSync(local) ? local : 'mongod',
    ['--dbpath', data, '--bind_ip', '127.0.0.1', '--port', '27017'],
    { stdio: 'inherit' },
  )
  db.on('error', () => {
    console.error(
      'Cannot start mongod. Install MongoDB Community and add mongod to PATH.',
    )
    process.exitCode = 1
  })
  db.on('exit', (code) => {
    process.exitCode = code ?? 0
  })
}
