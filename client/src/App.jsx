import { stopPush } from './pages/AlertSettings'
import { LiveProvider } from './context/Live'
import Gate from './pages/Gate'
import Dashboard from './pages/Dashboard'
import React, { useContext, useState } from 'react'
import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom'
import { Auth, AuthProvider } from './context/Auth'
import Form from './pages/auth/Form'
import { api } from './services/api'

const cloud = import.meta.env.MODE === 'cloud'
const roles = ['student', 'warden', 'guard']
function Portal({ role }) {
  const { user, setUser } = useContext(Auth)
  const [error, setError] = useState('')
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== role) return <Navigate to="/unauthorized" replace />
  async function logout() {
    try {
      await stopPush().catch(() => {})
      await api('logout', {})
    } catch (err) {
      setError(err.message)
      return
    }
    setUser(null)
  }
  const Page = role === 'guard' ? Gate : Dashboard
  return (
    <LiveProvider>
      <Page {...{ user, logout, error }} />
    </LiveProvider>
  )
}
function Home() {
  const { user } = useContext(Auth)
  if (user) return <Navigate to={'/' + user.role} replace />
  return (
    <section>
      <small>HOSTEL OUTPASS MANAGEMENT</small>
      <h1>Choose your portal</h1>
      <p>
        Independent student project inspired by IIIT Allahabad. Use demo
        credentials only.
      </p>
      <p>
        Request a trip, review hostel applications or verify a pass at the gate.
      </p>
      {roles.map((role) => (
        <Link className="portal" key={role} to="/login" state={{ role }}>
          {role === 'guard' ? 'Security guard' : role}{' '}
          <i aria-hidden="true">→</i>
        </Link>
      ))}
      <nav>
        <Link to="/register">New student? Create an account</Link>
      </nav>
    </section>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <main>
          <header>
            <Link to="/">
              <b>CP</b> CampusPass
            </Link>
          </header>
          {cloud && <p role="note">Independent student project. Only the designated student can register or reset a password.</p>}
          <Routes>
            <Route path="/" element={<Home />} />
            {[
              'login',
              'register',
              'verify-otp',
              'forgot-password',
              'reset-password',
            ].map((page) => (
              <Route
                key={page}
                path={'/' + page}
                element={<Form key={page} page={page} />}
              />
            ))}
            {roles.map((role) => (
              <Route
                key={role}
                path={'/' + role + '/*'}
                element={<Portal role={role} />}
              />
            ))}
            <Route
              path="/unauthorized"
              element={
                <section>
                  Access denied. <Link to="/">Your portal</Link>
                </section>
              }
            />
            <Route
              path="*"
              element={
                <section>
                  Page not found. <Link to="/">Home</Link>
                </section>
              }
            />
          </Routes>
        </main>
      </AuthProvider>
    </BrowserRouter>
  )
}
