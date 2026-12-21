import 'dotenv/config'
import { validateConfig, brevoTransport } from '../services/otp.js'
try {
  validateConfig()
  if (process.env.EMAIL_MODE !== 'restricted') throw Error()
  await brevoTransport().verify()
  console.log(
    'Brevo SMTP authentication succeeded. No message sent. Test the verified sender with Forgot password.',
  )
} catch (error) {
  console.error(
    error.publicMessage ||
      'Check restricted mode, recipient, SMTP credentials and network connectivity.',
  )
  process.exitCode = 1
}
