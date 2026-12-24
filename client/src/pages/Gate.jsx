import { Live } from '../context/Live'
import React, { useEffect, useRef, useState } from 'react'
import { request } from '../services/api'
import './gate.css'

export function Ticket({ pass }) {
  const [ticket, setTicket] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const entry = pass.movementStatus === 'outside'
  if (pass.movementStatus === 'returned')
    return (
      <p>
        Return recorded
        {Date.parse(pass.actualReturnTime) > Date.parse(pass.returnDate)
          ? ' · Late'
          : ''}
      </p>
    )
  if (!entry && pass.status !== 'approved') return null
  if (!entry && now >= Date.parse(pass.returnDate))
    return <p>Exit window closed.</p>
  const purpose = entry ? 'entry' : 'exit'
  const seconds = ticket
    ? Math.ceil((Date.parse(ticket.expiresAt) - now) / 1000)
    : 0
  async function generate() {
    setBusy(true)
    setError('')
    try {
      setTicket(
        await request('outpasses/' + pass.outpassId + '/qr', { purpose }),
      )
      setNow(Date.now())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="ticket">
      <h2>{entry ? 'Return to campus' : 'Gate exit'}</h2>
      <p>
        Show this one-time pass with your student ID. Generating another code
        replaces the previous one.
      </p>
      {!entry && now < Date.parse(pass.departureDate) && (
        <p>
          Exit available from {new Date(pass.departureDate).toLocaleString()}.
          Generate your code near departure.
        </p>
      )}
      {ticket &&
        (seconds > 0 ? (
          <>
            <img src={ticket.image} alt={purpose + ' QR code'} />
            <p>
              Expires in {Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, '0')}
            </p>
            <details>
              <summary>Manual verification code</summary>
              <code>{ticket.token}</code>
            </details>
          </>
        ) : (
          <p>Code expired</p>
        ))}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={generate}>
        {ticket ? 'Replace' : 'Generate'} {purpose} QR
      </button>
    </div>
  )
}

function Camera({ onCode, close }) {
  const video = useRef(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let stopped = false,
      stream,
      timer
    const stop = () => stream?.getTracks().forEach((track) => track.stop())
    async function start() {
      const { default: decode } = await import('jsqr')
      if (stopped) return
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      if (stopped) return stop()
      const el = video.current
      el.srcObject = stream
      await el.play()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      function scan() {
        if (stopped) return
        const w = (canvas.width = 640),
          h = (canvas.height = Math.round((w * el.videoHeight) / el.videoWidth))
        if (h > 0) {
          ctx.drawImage(el, 0, 0, w, h)
          const result = decode(ctx.getImageData(0, 0, w, h).data, w, h)
          if (result) {
            stop()
            onCode(result.data)
            return
          }
        }
        timer = setTimeout(scan, 180)
      }
      scan()
    }
    start().catch(() => {
      stop()
      if (!stopped)
        setError(
          'Camera unavailable. Allow camera access on localhost or HTTPS, or use manual input.',
        )
    })
    return () => {
      stopped = true
      clearTimeout(timer)
      stop()
    }
  }, [])
  return (
    <>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <video autoPlay muted playsInline ref={video} />
      )}
      <button className="quiet" onClick={close}>
        Close camera
      </button>
    </>
  )
}

export default function Gate({ user, logout, error }) {
  const [token, setToken] = useState(''),
    [preview, setPreview] = useState(null),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [camera, setCamera] = useState(false),
    [stats, setStats] = useState(null)
  const { revision } = React.useContext(Live)
  async function refresh() {
    try {
      setStats(await request('guard/summary'))
    } catch (e) {
      setMessage(e.message)
    }
  }
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 60000)
    return () => clearInterval(timer)
  }, [revision])
  async function scanPhoto(event){
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(file.size>15*1024*1024)return setMessage('Choose a photo smaller than 15 MB.')
    setBusy(true)
    const url=URL.createObjectURL(file)
    try{
      const image=new Image()
      image.src=url
      await image.decode()
      const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight))
      const canvas=document.createElement('canvas')
      const w=canvas.width=Math.round(image.naturalWidth*scale)
      const h=canvas.height=Math.round(image.naturalHeight*scale)
      const ctx=canvas.getContext('2d')
      ctx.drawImage(image,0,0,w,h)
      const {default:decode}=await import('jsqr')
      const qr=decode(ctx.getImageData(0,0,w,h).data,w,h)
      if(!qr)throw Error()
      await verify(qr.data)
    }catch{setMessage('Could not read the QR. Try a clearer photo or enter the token.')}
    finally{URL.revokeObjectURL(url);setBusy(false)}
  }
  async function verify(value, confirm = false) {
    setCamera(false)
    setBusy(true)
    setMessage('')
    setPreview(null)
    setToken('')
    try {
      const data = await request('guard/verify-qr', { token: value, confirm })
      if (confirm)
        setMessage(
          data.name +
            ' · ' +
            data.purpose +
            ' recorded' +
            (data.late ? ' · Late return' : ''),
        )
      else setPreview({ ...data, token: value })
    } catch (e) {
      setMessage(e.message)
    } finally {
      setBusy(false)
      refresh()
    }
  }
  return (
    <section className="gate">
      <small>SECURITY · {user.name}</small>
      <h1>Gate verification</h1>
      {stats && <p>{stats.count} movements confirmed by you</p>}
      {stats?.monitoring && <div className="gateCounts" aria-label="Campus movements">
        {Object.entries({ outside: 'Outside', dueSoon: 'Due in 30 min', overdue: 'Overdue',
          exits: 'Exits today', entries: 'Returns today', late: 'Late today' }).map(([key, label]) =>
          <div key={key} className={key === 'overdue' && stats.monitoring[key] ? 'urgent' : ''}>
            <strong>{stats.monitoring[key]}</strong>{label}
          </div>)}
      </div>}
      {preview ? (
        <div className="identity">
          <small>
            {preview.purpose.toUpperCase()} · {preview.outpassId}
          </small>
          <h2>{preview.name}</h2>
          <p>
            {preview.enrollmentNumber} · {preview.hostel}
          </p>
          <p>
            Compare the student's physical ID with these details before
            confirming.
          </p>
          <button onClick={() => verify(preview.token, true)}>
            Confirm {preview.purpose}
          </button>
          <button className="quiet" onClick={() => setPreview(null)}>
            Cancel
          </button>
        </div>
      ) : camera ? (
        <Camera onCode={verify} close={() => setCamera(false)} />
      ) : (
        <>
          <button
            disabled={busy}
            onClick={() => {
              setMessage('')
              setCamera(true)
            }}
          >
            Scan with camera
          </button>
          <label className="photo">Scan QR from photo
            <input type="file" accept="image/*" disabled={busy} onChange={scanPhoto}/>
          </label>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              verify(token.trim())
            }}
          >
            <label>
              Manual token
              <input
                type="text"
                autoCapitalize="none" autoCorrect="off" autoComplete="off"
                spellCheck={false}
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
            <button className="quiet" disabled={busy}>
              {busy ? 'Checking…' : 'Check token'}
            </button>
          </form>
        </>
      )}
      {(message || error) && <p role="status">{error || message}</p>}
      {stats && (
        <>
          {[
            ['Recent movements', stats.recent],
            ['Recent failed checks', stats.failures],
          ].map(([label, rows]) => (
            <div key={label}>
              <h3>{label}</h3>
              {!rows.length && <p>No records yet</p>}
              {rows.map((row, i) => (
                <div className="event" key={i}>
                  {row.reason ||
                    row.type +
                      ' · ' +
                      row.outpassId +
                      (row.late ? ' · late' : '')}
                  <time>
                    {new Date(row.time || row.createdAt).toLocaleString()}
                  </time>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      <button className="quiet" onClick={logout}>
        Sign out
      </button>
    </section>
  )
}
