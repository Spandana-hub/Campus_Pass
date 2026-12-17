import React, { useState } from 'react'
import { request } from '../services/api'
export function duration(minutes) {
  return Math.floor(minutes / 60) + 'h ' + Math.round(minutes % 60) + 'm'
}
export default function Apply({ user, done }) {
  const [start, setStart] = useState(''),
    [end, setEnd] = useState('')
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const minutes = (new Date(end) - new Date(start)) / 60000
  async function submit(e) {
    e.preventDefault()
    if (!(minutes > 0 && new Date(start) > Date.now()))
      return setError('Choose a future departure and a later return.')
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    try {
      const result = await request('outpasses', {
        ...data,
        departureDate: new Date(start).toISOString(),
        returnDate: new Date(end).toISOString(),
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
      <form onSubmit={submit}>
        <div className="pair">
          <label>
            Departure
            <input
              type="datetime-local"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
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
