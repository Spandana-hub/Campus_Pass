import React, { useEffect, useState } from 'react'
import { request } from '../services/api'

const supported = () => window.isSecureContext && 'serviceWorker' in navigator &&
  'PushManager' in window && 'Notification' in window

export async function stopPush() {
  if (!supported()) return
  const registration = await navigator.serviceWorker.getRegistration()
  const sub = await registration?.pushManager.getSubscription()
  if (!sub) return
  try {
    await request('alerts/unsubscribe', { endpoint: sub.endpoint })
  } finally {
    await sub.unsubscribe()
  }
}

export default function AlertSettings() {
  const [options, setOptions] = useState(null)
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    request('alerts').then(async data => {
      setOptions(data)
      if (!data.publicKey || !supported()) return
      await navigator.serviceWorker.register('/sw.js')
      const registration = await navigator.serviceWorker.ready
      const sub = await registration.pushManager.getSubscription()
      setEnabled(!!sub)
    }).catch(() => setError('Could not load alert settings.'))
  }, [])
  async function change(channel) {
    setBusy(true)
    setError('')
    try {
      if (channel === 'email') {
        const result = await request('alerts/email', { enabled: !options.emailEnabled })
        setOptions({ ...options, emailEnabled: result.enabled })
      } else if (enabled) {
        await stopPush()
        setEnabled(false)
      } else {
        if (await Notification.requestPermission() !== 'granted')
          throw Error('Allow notifications in your browser settings to enable device alerts.')
        const registration = await navigator.serviceWorker.ready
        const sub = await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: options.publicKey,
        })
        try {
          await request('alerts/subscribe', sub.toJSON())
          setEnabled(true)
        } catch (err) {
          await sub.unsubscribe()
          throw err
        }
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <details className="alertSettings">
    <summary>Alert settings</summary>
    <p>Students still outside get reminders 60, 30 and 15 minutes before return.
      At the deadline, the student and assigned warden get an overdue alert.</p>
    {options?.canEmail && <button disabled={busy} onClick={() => change('email')}>
      {options.emailEnabled ? 'Turn off' : 'Turn on'} return emails
    </button>}
    {options?.publicKey && (supported() ?
      <button disabled={busy} onClick={() => change('push')}>
        {enabled ? 'Turn off' : 'Turn on'} device alerts
      </button> : <p>Device alerts require a supported browser. On iPhone, open CampusPass from the Home Screen.</p>)}
    {options && !options.publicKey && <p>Device alerts are not configured on this server.</p>}
    {error && <p role="alert">{error}</p>}
  </details>
}
