import React, { useState, useEffect, useContext, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Live } from '../context/Live'
import { request } from '../services/api'
import AlertSettings from './AlertSettings'
import './alerts.css'
import './inbox.css'

export default function Inbox({ base }) {
  const { online, inbox } = useContext(Live)
  const [rows, setRows] = useState(null),
    [error, setError] = useState(''),
    [version, refresh] = useState(0)
  const dialog = useRef(null)
  useEffect(() => {
    let active = true
    request('notifications')
      .then((data) => {
        if (active) {
          setRows(data)
          setError('')
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [inbox, version])
  async function mark(id) {
    try {
      await request(
        'notifications/' + (id ? id + '/read' : 'read-all'),
        {},
        'PATCH',
      )
      refresh((v) => v + 1)
    } catch (e) {
      setError(e.message)
    }
  }
  const count = rows?.filter((n) => !n.isRead).length || 0
  return (
    <div className="inbox">
      <button
        className="bell"
        aria-label={'Notifications, ' + count + ' unread'}
        onClick={() => {
          refresh((v) => v + 1)
          dialog.current.showModal()
        }}
      >
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M5 10a7 7 0 0 1 14 0v4l2 4H3l2-4zM10 21h4" />
        </svg>
        {count > 0 && <strong>{count}</strong>}
      </button>
      <small aria-live="polite">{online ? 'Live' : 'Reconnecting'}</small>
      <dialog ref={dialog} aria-label="Notifications">
        <div className="bar">
          <h2>Notifications</h2>
          <button className="quiet" onClick={() => dialog.current.close()}>
            Close
          </button>
        </div>
        <div className="bar">
          <p>{count} unread</p>
          <button disabled={!count} onClick={() => mark()}>
            Mark all as read
          </button>
        </div>
        <AlertSettings />
        {error ? (
          <p role="alert">{error}</p>
        ) : !rows ? (
          <p>Loading…</p>
        ) : !rows.length ? (
          <p>No notifications yet.</p>
        ) : (
          rows.map((n) => (
            <article key={n._id} className={n.isRead ? '' : 'unread'}>
              <Link
                to={base + '/pass/' + n.relatedOutpassId}
                onClick={() => {
                  if (!n.isRead) mark(n._id)
                  dialog.current.close()
                }}
              >
                {n.message}
              </Link>
              <time>{new Date(n.createdAt).toLocaleString()}</time>
              {!n.isRead && (
                <button onClick={() => mark(n._id)}>Mark as read</button>
              )}
            </article>
          ))
        )}
      </dialog>
    </div>
  )
}
