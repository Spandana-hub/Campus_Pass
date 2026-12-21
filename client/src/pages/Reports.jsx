import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { request } from '../services/api'
import './reports.css'

const time = (value) =>
  new Date(value).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  })
const actions = [
  'submitted',
  'approved',
  'rejected',
  'revoked',
  'qr_generated_exit',
  'qr_generated_entry',
  'qr_replaced',
  'qr_revocation',
  'qr_verified',
  'verification_failed',
  'duplicate_scan',
  'exit',
  'entry',
]
const label = (s) => s.replaceAll('_', ' ').replace('qr', 'QR')
const passLink = (base, id) => <Link to={base + '/pass/' + id}>{id}</Link>

function Table({ head, rows }) {
  if (!rows.length) return <p>No matching records.</p>
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j} data-label={head[j]}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Overview({ data, base }) {
  const {
    totals,
    approvalRate,
    decided,
    days,
    hostels,
    outside,
    overdue,
    returned,
  } = data
  const peak = Math.max(1, ...days.flatMap((d) => [d.entry, d.exit]))
  return (
    <>
      <div className="stats">
        {Object.entries(totals).map(([key, value]) => (
          <article key={key}>
            {key}
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <section>
        <div className="bar">
          <h2>Approval rate</h2>
          <strong>
            {approvalRate === null ? 'No decisions' : approvalRate + '%'}
          </strong>
        </div>
        <progress
          max="100"
          value={approvalRate ?? 0}
          aria-label="Approval rate"
        />
        <p>
          {totals.approved} approved out of {decided} decided applications
          (approved + rejected). Pending and revoked passes are excluded.
        </p>
      </section>
      <section>
        <div className="bar">
          <h2>Gate traffic · last 7 days</h2>
          <small>IST</small>
        </div>
        <div className="legend">
          Exits <i /> Entries <i />
        </div>
        <div className="chart">
          {days.map((d) => (
            <div key={d.date}>
              <div className="bars">
                {['exit', 'entry'].map((type) => (
                  <div
                    key={type}
                    className={type}
                    aria-label={d.date + ' ' + type + ' ' + d[type]}
                    style={{ height: (d[type] / peak) * 100 + '%' }}
                  >
                    <em>{d[type]}</em>
                  </div>
                ))}
              </div>
              {d.date.slice(8)}/{d.date.slice(5, 7)}
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2>Applications by hostel</h2>
        <Table
          head={[
            'Hostel',
            'Total',
            'Pending',
            'Approved',
            'Rejected',
            'Revoked',
          ]}
          rows={hostels.map((h) => [
            h.hostel,
            h.total,
            h.pending,
            h.approved,
            h.rejected,
            h.revoked,
          ])}
        />
      </section>
      <div className="stats">
        {[
          ['Outside', outside.length],
          ['Overdue', overdue],
          ['Returned', returned],
        ].map(([title, value]) => (
          <article key={title}>
            {title}
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <section>
        <h2>Students outside campus</h2>
        <p>Earliest expected returns first · IST</p>
        <Table
          head={[
            'Outpass',
            'Student',
            'Enrollment',
            'Hostel',
            'Exited',
            'Expected return',
            'Status',
          ]}
          rows={outside.map((p) => [
            passLink(base, p.id),
            p.name,
            p.enrollment,
            p.hostel,
            time(p.exit),
            time(p.due),
            p.overdue ? <span className="rejected">Overdue</span> : 'Outside',
          ])}
        />
      </section>
    </>
  )
}

export default function Reports({ page, user, base, revision }) {
  const analytics = page === 'analytics',
    audit = page === 'audit',
    warden = user.role === 'warden'
  const [attempt, retry] = useState(0)
  const [filters, setFilters] = useState({}),
    [index, setIndex] = useState(1),
    [data, setData] = useState(null),
    [error, setError] = useState('')
  const url = analytics
    ? 'analytics/overview'
    : (audit ? 'audit-logs' : 'movements') +
      '?' +
      new URLSearchParams({ ...filters, page: index })
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const result = await request(url)
        if (active) {
          setData(result)
          setError('')
        }
      } catch (e) {
        if (active) setError(e.message)
      }
    }
    load()
    const timer = setInterval(load, 60000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [url, revision, attempt])
  function change(n, values = filters) {
    retry((x) => x + 1)
    setData(null)
    setIndex(n)
    setFilters(values)
    setError('')
  }
  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))

    change(1, values)
  }
  const title = analytics
    ? 'Analytics'
    : audit
      ? 'Audit history'
      : 'Movement history'
  const clear = () => {
    if (index !== 1 || Object.keys(filters).length) change(1, {})
  }
  return (
    <div className="reports">
      <h1>{title}</h1>
      {!analytics && (
        <section>
          <form onSubmit={submit} onReset={clear}>
            <div className="filters">
              <label>
                Search
                <input
                  type="search"
                  name="search"
                  maxLength={100}
                  placeholder={
                    audit ? 'Actor, student or ID' : 'Student or enrollment'
                  }
                />
              </label>
              <label>
                Outpass ID
                <input name="id" placeholder="CP-…" maxLength={40} />
              </label>
              {warden && (
                <label>
                  Hostel
                  <select name="hostel">
                    <option value="">All assigned</option>
                    {user.assignedHostels.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {audit ? 'Action' : 'Movement'}
                <select name="action">
                  <option value="">All</option>
                  {(audit ? actions : ['exit', 'entry']).map((a) => (
                    <option key={a} value={a}>
                      {label(a)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From (IST)
                <input type="date" name="from" />
              </label>
              <label>
                Through (IST)
                <input type="date" name="to" />
              </label>
            </div>
            <div className="bar">
              <button>Apply filters</button>
              <button type="reset" className="quiet">
                Clear
              </button>
            </div>
          </form>
        </section>
      )}
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading records…</p>
      ) : analytics ? (
        <Overview data={data} base={base} />
      ) : (
        <section>
          <div className="bar">
            <h2>{data.total} records</h2>
            <small>INDIA TIME</small>
          </div>
          <Table
            head={[
              'Time',
              'Student',
              'Enrollment',
              'Outpass',
              'Hostel',
              ...(audit
                ? ['Action', 'Actor', 'Role', 'Outcome', 'Details']
                : ['Movement', ...(warden ? ['Guard'] : []), 'Return']),
            ]}
            rows={data.rows.map((r) => [
              time(r.time),
              r.student?.name,
              r.student?.enrollmentNumber,
              passLink(base, r.outpassId),
              r.hostel,
              label(r.action),
              ...(audit
                ? [r.actor?.name, r.role, r.outcome, r.reason || '—']
                : [
                    ...(warden ? [r.actor?.name] : []),
                    r.action === 'entry' ? (r.late ? 'Late' : 'On time') : '—',
                  ]),
            ])}
          />
          <div className="bar">
            <button
              className="quiet"
              disabled={index === 1}
              onClick={() => change(index - 1)}
            >
              Previous
            </button>
            <p>
              Page {index} of {Math.max(1, Math.ceil(data.total / 10))}
            </p>
            <button
              className="quiet"
              disabled={index * 10 >= data.total}
              onClick={() => change(index + 1)}
            >
              Next
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
