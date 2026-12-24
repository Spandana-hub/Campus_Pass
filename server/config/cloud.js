// Dedicated process. Never load the laptop's .env or inherit its account keys.
export function cloudConfig(env) {
  const { CLOUD_ORIGIN: origin = env.RENDER_EXTERNAL_URL, CLOUD_MONGO_URI: uri, CLOUD_JWT_SECRET: secret } = env
  const port = Number(env.PORT ?? 8080)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Invalid PORT')
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d+)?$/.test(origin) ||
      !URL.canParse(origin) || new URL(origin).origin !== origin)
    throw Error('CLOUD_ORIGIN must be one exact HTTPS origin')
  if (!/^mongodb\+srv:\/\/[^:@/?#\s]+:[^@/?#\s]+@[a-z0-9.-]+\.mongodb\.net\/campuspass_demo$/.test(uri))
    throw Error('Use a dedicated Atlas URI ending in /campuspass_demo without query options')
  if (!/^[0-9a-f]{64}$/i.test(secret) || new Set(secret).size < 10 ||
      secret === env.JWT_SECRET || secret === env.OTP_SECRET)
    throw Error('Generate an independent random 32-byte hex CLOUD_JWT_SECRET')
  if (Object.keys(env).some(k => !!env[k] && /^(SMTP_|OTP_|MONGO_URI$|JWT_SECRET$|EMAIL_MODE$|.*_PASSWORD$)/.test(k)))
    throw Error('Remove local database, email and account settings from the cloud process')
  const student = env.CLOUD_STUDENT_EMAIL?.trim().toLowerCase()
  if (!/^(iib|iec|iit)[0-9]{7}@iiita[.]ac[.]in$/.test(student) ||
      !env.BREVO_API_KEY?.trim() || !/^[^@\s,<>]+@[^@\s,<>]+\.[a-z]+$/i.test(env.BREVO_SENDER ?? '') ||
      !/^[0-9a-f]{64}$/i.test(env.CLOUD_OTP_SECRET) ||
      new Set(env.CLOUD_OTP_SECRET).size < 10 || env.CLOUD_OTP_SECRET === secret)
    throw Error('Missing restricted cloud email settings or independent OTP secret')
  return { origin, uri, secret, port, student, otp: env.CLOUD_OTP_SECRET,
    key: env.BREVO_API_KEY, sender: env.BREVO_SENDER }
}

export function configureCloud(config) {
  Object.assign(process.env, {
    NODE_ENV: 'production',
    CLIENT_URL: config.origin,
    JWT_SECRET: config.secret,
    EMAIL_MODE: 'brevo-api',
    EMAIL_DOMAIN: 'iiita.ac.in',
    CLOUD_STUDENT_EMAIL: config.student,
    BREVO_API_KEY: config.key,
    BREVO_SENDER: config.sender,
    OTP_SECRET: config.otp,
    CAMPUSPASS_CLOUD: '1',
  })
}
