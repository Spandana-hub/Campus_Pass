import { createServer } from 'node:http'
import { attachRealtime } from './services/realtime.js'
import { validateConfig } from './services/otp.js'
import 'dotenv/config'
import app from './app.js'
import { connectDatabase } from './config/database.js'

validateConfig()
const port = Number(process.env.PORT || 5000)
const server = createServer(app)
attachRealtime(server, app)
server.listen(port, '127.0.0.1', () => {
  console.log(`CampusPass API at http://localhost:${port}`)
  connectDatabase()
})
