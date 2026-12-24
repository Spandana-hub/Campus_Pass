import Reports from './Reports'
import Inbox from './Inbox'
import { Live } from '../context/Live'
import { Ticket } from './Gate'
import React, { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { request } from '../services/api'
import Apply, { duration } from './Apply'
import '../dashboard.css'
const statuses = ['pending', 'approved', 'rejected', 'revoked']
const time = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—'
const day = (value) => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })
const badge = (status) => <span className={status}>{status}</span>

function Details({ pass, warden, refresh }) {
  const [remarks, setRemarks] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  if (!pass) return <section>Application not found.</section>
  const actions =
    pass.status === 'pending'
      ? ['Approve', 'Reject']
      : pass.status === 'approved' && pass.movementStatus !== 'returned'
        ? ['Revoke']
        : []
  async function decide(action) {
    if (!window.confirm(action + ' ' + pass.outpassId + '?')) return
    setBusy(true)
    try {
      const status = {
        Approve: 'approved',
        Reject: 'rejected',
        Revoke: 'revoked',
      }[action]
      await request(
        'outpasses/' + pass.outpassId + '/status',
        { status, remarks },
        'PATCH',
      )
      setRemarks('')
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const fields = {
    Student: pass.studentId.name,
    Enrollment: pass.studentId.enrollmentNumber,
    Hostel: pass.hostel,
    Room: pass.roomNumber,
    Departure: time(pass.departureDate),
    'Expected return': time(pass.returnDate),
    Duration: duration(pass.duration),
    Submitted: time(pass.createdAt),
    Purpose: pass.purpose,
    Destination: pass.destination,
    'Actual exit': time(pass.actualExitTime),
    'Actual return': time(pass.actualReturnTime),
    ...(pass.reviewedAt && {
      Reviewed: pass.reviewedBy?.name + ' · ' + time(pass.reviewedAt),
      'Warden remarks': pass.wardenRemarks || '—',
    }),
    ...(pass.revokedAt && {
      Revoked: pass.revokedBy?.name + ' · ' + time(pass.revokedAt),
      'Revocation remarks': pass.revocationRemarks || '—',
    }),
  }
  return (
    <section>
      <div className="bar">
        <h2>{pass.outpassId}</h2>
        {badge(pass.status)}
      </div>
      <dl className="pair">
        {Object.entries(fields).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!warden && (
        <Ticket key={pass.status + pass.movementStatus} pass={pass} />
      )}
      {warden && actions.length > 0 && (
        <>
          <label>
            Remarks (optional)
            <textarea
              rows="3"
              maxLength={500}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </label>
          <div className="bar">
            {actions.map((a) => (
              <button
                key={a}
                className={a === 'Approve' ? '' : 'danger'}
                disabled={busy}
                onClick={() => decide(a)}
              >
                {a}
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

function Records({ data, user, page, base }) {
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [hostel, setHostel] = useState(''),
    [date, setDate] = useState('')
  const home = !page,
    queue = page === 'requests'
  const rows = home
    ? data.slice(0, 5)
    : data.filter(
        (p) =>
          (!queue || p.status === 'pending') &&
          (!status || p.status === status) &&
          (!hostel || p.hostel === hostel) &&
          (!date || day(p.departureDate) === date) &&
          [
            p.studentId.name,
            p.studentId.enrollmentNumber,
            p.outpassId,
            p.destination,
            p.purpose,
          ]
            .join(' ')
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
      )
  const outside = data.filter((p) => p.movementStatus === 'outside')
  const counts = {
    Total: data.length,
    Pending: data.filter((p) => p.status === 'pending').length,
    Approved: data.filter((p) => p.status === 'approved').length,
    Rejected: data.filter((p) => p.status === 'rejected').length,
    Revoked: data.filter((p) => p.status === 'revoked').length,
  }
  if (user.role === 'warden') {
    counts.Outside = outside.length
    counts.Overdue = outside.filter(
      (p) => Date.parse(p.returnDate) < Date.now(),
    ).length
  }
  return (
    <>
      {home && (
        <div className="stats">
          {Object.entries(counts).map(([label, count]) => (
            <article key={label}>
              {label}
              <strong>{count}</strong>
            </article>
          ))}
        </div>
      )}
      <section>
        <div className="bar">
          <h2>
            {home
              ? 'Recent applications'
              : queue
                ? 'Pending requests'
                : 'Application history'}
          </h2>
          {home && <Link to={base + '/history'}>View all →</Link>}
        </div>
        {!home && (
          <div className="filters">
            <label>
              Search
              <input
                type="search"
                placeholder="Name, ID, enrollment…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            {!queue && (
              <label>
                Status
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">All statuses</option>
                  {statuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
            {user.role === 'warden' && (
              <label>
                Hostel
                <select
                  value={hostel}
                  onChange={(e) => setHostel(e.target.value)}
                >
                  <option value="">All hostels</option>
                  {user.assignedHostels.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Departure date
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
        )}
        {rows.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Outpass</th>
                  <th>{user.role === 'student' ? 'Destination' : 'Student'}</th>
                  <th>Departure</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.outpassId}>
                    <td data-label="Outpass">
                      <Link to={base + '/pass/' + p.outpassId}>
                        {p.outpassId}
                      </Link>
                    </td>
                    <td data-label={user.role==='student'?'Destination':'Student'}>
                      {user.role === 'student'
                        ? p.destination
                        : p.studentId.name + ' · ' + p.hostel}
                    </td>
                    <td data-label="Departure">{time(p.departureDate)}</td>
                    <td data-label="Status">{badge(p.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>{home ? 'No applications yet.' : 'No matching applications.'}</p>
        )}
      </section>
    </>
  )
}

export default function Dashboard({ user, logout, error }) {
  const { '*': path } = useParams(),
    navigate = useNavigate()
  const live = React.useContext(Live)
  const [page, id] = path.split('/')
  const [data, setData] = useState(null),
    [failed, setFailed] = useState(''),
    [revision, setRevision] = useState(0)
  const refresh = () => setRevision((n) => n + 1)
  useEffect(() => {
    if (
      user.role === 'warden' &&
      ['analytics', 'audit', 'movements'].includes(page)
    ) {
      setFailed('')
      return
    }
    let live = true
    setFailed('')
    request('outpasses')
      .then((rows) => {
        if (live) setData(rows)
      })
      .catch((err) => {
        if (live) setFailed(err.message)
      })
    return () => {
      live = false
    }
  }, [path, revision, live.revision])
  const base = '/' + user.role,
    warden = user.role === 'warden'
  const links = {
    '': 'Dashboard',
    ...(warden ? { requests: 'Review requests' } : { apply: 'New outpass' }),
    history: 'History',
    movements: 'Movements',
    ...(warden ? { analytics: 'Analytics', audit: 'Audit history' } : {}),
  }
  return (
    <div className="desk">
      <aside>
        <Link className="brand" to={base}>
          <b>CP</b> CampusPass
        </Link>
        <nav>
          {Object.entries(links).map(([key, label]) => (
            <NavLink end key={key} to={base + (key ? '/' + key : '')}>
              {label}
            </NavLink>
          ))}
        </nav>
        <button onClick={logout}>Sign out</button>
      </aside>
      <div className="workspace">
        <div className="bar">
          <div>
            <small>{user.role.toUpperCase()} PORTAL</small>
            <h1>{user.name}</h1>
          </div>
          <div className="liveTools">
            <Inbox base={base} />
            <button className="quiet" onClick={refresh}>
              Refresh
            </button>
          </div>
        </div>
        <p>
          {warden
            ? user.employeeId + ' · ' + user.assignedHostels.join(', ')
            : user.enrollmentNumber +
              ' · ' +
              user.hostel +
              ' · Room ' +
              user.roomNumber}
          {!warden && data && (
            <>
              {' '}
              ·{' '}
              {data.some((p) => p.movementStatus === 'outside')
                ? 'Outside campus'
                : 'On campus'}
            </>
          )}
        </p>
        {(error || failed) && <p role="alert">{error || failed}</p>}
        {Object.hasOwn(links, page) &&
        ['movements', 'analytics', 'audit'].includes(page) ? (
          <Reports
            key={page}
            {...{ page, user, base }}
            revision={revision + live.revision}
          />
        ) : !data ? (
          !failed && 'Loading applications…'
        ) : page === 'apply' && !warden ? (
          <Apply
            user={user}
            done={(id) => {
              setData(null)
              navigate(base + '/pass/' + id)
            }}
          />
        ) : page === 'pass' ? (
          <Details
            key={id}
            pass={data.find((p) => p.outpassId === id)}
            warden={warden}
            refresh={refresh}
          />
        ) : Object.hasOwn(links, page) ? (
          <Records key={page} {...{ data, user, page, base }} />
        ) : (
          <section>Page not found.</section>
        )}
      </div>
    </div>
  )
}
