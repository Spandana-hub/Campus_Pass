// Cloud mail never falls back to console or a user-supplied destination.
export async function sendCloudCode(email, purpose, code) {
  return sendMail(email, purpose === 'reset' ? 'CampusPass password reset' : 'CampusPass registration',
    'Your CampusPass code is ' + code +
    '. It expires in five minutes. Never share it. Ignore this if you did not request it.')
}

export function sendCloudReminder(email, message) {
  return sendMail(email, 'CampusPass return reminder', message)
}

async function sendMail(email, subject, textContent) {
  const recipient = process.env.CLOUD_STUDENT_EMAIL
  if (!recipient || email !== recipient) throw Error('Recipient unavailable')
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.BREVO_SENDER, name: 'CampusPass' },
      to: [{ email: recipient }],
      subject, textContent,
    }),
  })
  if (!response.ok || !(await response.json()).messageId) throw Error('Delivery failed')
}
