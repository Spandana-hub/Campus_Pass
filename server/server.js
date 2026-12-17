import { validateConfig } from './services/otp.js'
import 'dotenv/config'
import app from './app.js'
import { connectDatabase } from './config/database.js'

validateConfig()
const port = Number(process.env.PORT || 5000)
app.listen(port, '127.0.0.1', () => {
  console.log(`CampusPass API at http://localhost:${port}`)
  connectDatabase()
})
