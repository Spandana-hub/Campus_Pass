import React, { useEffect, useState } from 'react'

const api = import.meta.env.VITE_API_URL || 'http://localhost:5000'

export default function App() {
  const [health, setHealth] = useState(null)

  async function check() {
    setHealth(null)
    try {
      // The API also sends useful status data when MongoDB is offline (503).
      const response = await fetch(api + '/api/health', { signal: AbortSignal.timeout(5000) })
      if (!response.ok && response.status !== 503) throw new Error()
      setHealth(await response.json())
    } catch {
      setHealth({ api: 'offline', database: 'unknown' })
    }
  }

  useEffect(() => { check() }, [])

  return <main>
    <header><b>CP</b> CampusPass</header>
    <section>
      <small>HOSTEL OUTPASS MANAGEMENT</small>
      <h1>System status</h1>
      <div aria-live="polite">
        {Object.entries({ api: 'Express API', database: 'MongoDB' }).map(([key, label]) =>
          <div className="row" key={key}>{label}
            <span className={health?.[key]}>{health?.[key] || 'checking…'}</span>
          </div>)}
        {health?.api === 'offline' && <p>Start the API and check the client URL settings.</p>}
        {health?.database === 'unavailable' && <p>Check MongoDB and MONGO_URI. The API retries automatically.</p>}
      </div>
      <button disabled={!health} onClick={check}>Check again</button>
    </section>
  </main>
}
