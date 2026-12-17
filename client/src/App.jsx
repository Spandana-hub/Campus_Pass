import Dashboard from './pages/Dashboard'
import React, { useContext, useState } from 'react'
import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom'
import { Auth, AuthProvider } from './context/Auth'
import Form from './pages/auth/Form'
import { api } from './services/api'

const roles = ['student', 'warden', 'guard']
function Portal({ role }) {
  const { user, setUser } = useContext(Auth)
  const [error, setError] = useState('')
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== role) return <Navigate to="/unauthorized" replace />
  async function logout() {
    try {
      await api('logout', {})
    } catch (err) {
      setError(err.message)
      return
    }
    setUser(null)
  }
  if (role !== 'guard') return <Dashboard {...{ user, logout, error }} />
  return (
    <section>
      <small>{role.toUpperCase()} PORTAL</small>
      <h1>Welcome, {user.name}</h1>
      <p>{user.email}</p>
      <p>
        {user.enrollmentNumber || user.employeeId} ·{' '}
        {user.hostel
          ? user.hostel + ' / Room ' + user.roomNumber
          : user.assignedHostels.join(', ') || 'Campus security'}
      </p>
      {error && <p>{error}</p>}
      <button onClick={logout}>Sign out</button>
    </section>
  )
}

function Home() {
  const { user } = useContext(Auth)
  if (user) return <Navigate to={'/' + user.role} replace />
  return (
    <section>
      <small>HOSTEL OUTPASS MANAGEMENT</small>
      <h1>Choose your portal</h1>
      {roles.map((role) => (
        <Link className="portal" key={role} to="/login" state={{ role }}>
          {role === 'guard' ? 'Security guard' : role} <i>→</i>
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
