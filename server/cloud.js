import { createServer } from 'node:http'
import mongoose from 'mongoose'
import { cloudConfig, configureCloud } from './config/cloud.js'

async function start() {
  const config = cloudConfig(process.env)
  configureCloud(config)
  // Cookie and origin policies are initialized on import.
  const { default: app } = await import('./app.js')
  const { attachRealtime } = await import('./services/realtime.js')
  await mongoose.connect(config.uri, {
    dbName: 'campuspass_demo', tls: true, serverSelectionTimeoutMS: 10000,
  })
  const { default: User } = await import('./models/User.js')
  const { staff } = await import('./config/staff.js')
  if (await User.exists({ email: { $nin: [config.student, ...staff.map(row => row.email)] } }))
    throw Error('Unexpected accounts in demo database')
  await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).init()))
  const { provisionStaff } = await import('./config/cloudStaff.js')
  await provisionStaff()
  const server = createServer(app)
  const io = attachRealtime(server, app)
  server.once('error', () => {
    console.error('Cloud listener failed')
    process.exit(1)
  })
  server.listen(config.port, '0.0.0.0', () => console.log('CampusPass cloud demo ready'))
  async function shutdown() {
    setTimeout(() => process.exit(1), 10000).unref()
    await io.close()
    await mongoose.disconnect()
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

start().catch(() => {
  console.error('Cloud startup failed. Check cloud configuration, frontend build and Atlas access.')
  process.exit(1)
})
