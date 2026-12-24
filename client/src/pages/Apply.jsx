import React, { useState } from 'react'
import { request } from '../services/api'
export function duration(minutes) {
  return Math.floor(minutes / 60) + 'h ' + Math.round(minutes % 60) + 'm'
}
export default function Apply({ user, done }) {
  // Produce campus wall times even when the browser uses a different time zone.
  const today = new Date(Date.now() + 330 * 60000)
  if (today.getUTCHours() >= 18) today.setUTCDate(today.getUTCDate() + 1)
  const day = today.toISOString().slice(0, 10)
  const [start, setStart] = useState(day + 'T18:00'),
    [end, setEnd] = useState(day + 'T22:30')
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const minutes = (new Date(end + '+05:30') - new Date(start + '+05:30')) / 60000
  async function submit(e) {
    e.preventDefault()
    if (!(minutes > 0 && new Date(start + '+05:30') > Date.now()))
      return setError('Choose a future departure and a later return.')
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    try {
      const result = await request('outpasses', {
        ...data,
        departureDate: new Date(start + '+05:30').toISOString(),
        returnDate: new Date(end + '+05:30').toISOString(),
      })
      done(result.outpassId)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <h2>New outpass</h2>
      <p>
        {user.name} · {user.enrollmentNumber} · {user.hostel} · Room{' '}
        {user.roomNumber}
      </p>
      <p>Campus time (IST) · Evening passes usually run from 6 PM to 10:30 PM.
        For a home visit, choose a later return date.</p>
      <form onSubmit={submit}>
        <div className="pair">
          <label>
            Departure
            <input
              type="datetime-local"
              required
              value={start}
              onChange={(e) => {
                const next = e.target.value
                if (next && start && end && start.slice(0, 10) === end.slice(0, 10))
                  setEnd(next.slice(0, 10) + end.slice(10))
                setStart(next)
              }}
            />
          </label>
          <label>
            Expected return
            <input
              type="datetime-local"
              required
              min={start}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>
        <p>
          Duration · {minutes > 0 ? duration(minutes) : 'Select travel times'}
        </p>
        <p>Once you leave, reminders follow the approved return time, including multi-day trips.</p>
        <label>
          Purpose
          <input
            name="purpose"
            required
            maxLength={200}
            pattern=".*\S.*"
            placeholder="Reason for leaving campus"
          />
        </label>
        <label>
          Destination address
          <textarea name="destination" required maxLength={400} rows="3" />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>
          {busy ? 'Submitting…' : 'Submit application'}
        </button>
      </form>
    </section>
  )
}
