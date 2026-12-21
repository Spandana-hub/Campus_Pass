import React, { useState, useContext } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Auth } from '../../context/Auth'
import { api } from '../../services/api'

const pages = {
  login: ['Sign in', 'email', 'password'],
  register: [
    'Student registration',
    'name',
    'enrollmentNumber',
    'hostel',
    'roomNumber',
    'email',
    'password',
    'confirmPassword',
  ],
  'verify-otp': ['Enter your registration code', 'email', 'code'],
  'forgot-password': ['Recover your account', 'email'],
  'reset-password': [
    'Choose a new password',
    'email',
    'code',
    'password',
    'confirmPassword',
  ],
}
const labels = {
  name: 'Full name',
  enrollmentNumber: 'Enrollment number',
  hostel: 'Hostel name',
  roomNumber: 'Room number',
  email: 'Email address',
  code: 'Six-digit code',
  password: 'Password',
  confirmPassword: 'Confirm password',
}

export default function Form({ page }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { refresh } = useContext(Auth)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(state?.message)
  const [title, ...fields] = pages[page]
  const login = page === 'login'
  const [config, setConfig] = useState(null)
  const [roll, setRoll] = useState('')
  const branch = config?.branches?.[roll.slice(0, 3)]
  const validRoll = branch && /^[A-Z]{3}[0-9]{7}$/.test(roll)
  const hostels = config?.hostels ?? {}
  React.useEffect(() => {
    if (page === 'register')
      api('registration-config')
        .then(setConfig)
        .catch(() =>
          setMessage('Could not load hostels. Check the API and reload.'),
        )
  }, [page])
  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (page === 'register' && !config) return
    if (page === 'register' && !validRoll)
      return setMessage(
        'Enter a valid enrollment number, for example IEC2024001.',
      )
    const action = event.nativeEvent.submitter?.value || page
    setBusy(true)
    setMessage('')
    try {
      if (
        action === page &&
        data.confirmPassword &&
        data.password !== data.confirmPassword
      )
        throw Error('Passwords must match.')
      if (
        action === page &&
        data.password &&
        new TextEncoder().encode(data.password).length > 72
      )
        throw Error('Password exceeds 72 bytes.')
      const result = await api(
        action,
        action === page ? data : { email: data.email },
      )
      if (action !== page) return setMessage(result.message)
      if (login) {
        const user = await refresh()
        return navigate('/' + user.role, { replace: true })
      }
      const next =
        { register: 'verify-otp', 'forgot-password': 'reset-password' }[page] ||
        'login'
      navigate('/' + next, {
        state: { email: data.email, message: result.message },
      })
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <small>HOSTEL OUTPASS MANAGEMENT</small>
      <h1>{title}</h1>
      {page === 'register' && config && (
        <p>
          Student addresses must end in <strong>@{config.domain}</strong>.{' '}
          {config.consoleMode &&
            'Use fictional details. The code appears in the backend terminal and does not prove mailbox ownership.'}
        </p>
      )}
      <form onSubmit={submit}>
        {login && (
          <p>Wardens and security guards use preconfigured demo accounts.</p>
        )}
        {login && (
          <fieldset aria-label="Choose your portal">
            {['student', 'warden', 'guard'].map((role) => (
              <label key={role}>
                <input
                  type="radio"
                  name="role"
                  value={role}
                  defaultChecked={role === (state?.role || 'student')}
                />
                {role === 'guard' ? 'Security' : role}
              </label>
            ))}
          </fieldset>
        )}
        {fields.map((key) => {
          if (key === 'hostel')
            return (
              <label key={key}>
                Hostel
                <select name="hostel" required defaultValue="">
                  <option value="" disabled>
                    Select your hostel
                  </option>
                  {['boys', 'girls'].map((group) => (
                    <optgroup
                      key={group}
                      label={
                        group === 'boys' ? "Boys' hostels" : "Girls' hostels"
                      }
                    >
                      {Object.keys(hostels)
                        .filter((h) => hostels[h] === group)
                        .map((code) => (
                          <option key={code}>{code}</option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )
          if (key === 'enrollmentNumber')
            return (
              <label key={key}>
                Enrollment number
                <input
                  required
                  name={key}
                  value={roll}
                  onChange={(e) => setRoll(e.target.value.trim().toUpperCase())}
                  placeholder="IEC2024001"
                  aria-describedby="roll-help"
                />
                <div id="roll-help" aria-live="polite">
                  {validRoll
                    ? 'Branch · ' + branch
                    : 'IIB (IT-BI), IEC (ECE) or IIT (IT), then four-digit year and three-digit roll number.'}
                </div>
              </label>
            )
          if (page === 'register' && key === 'email')
            return (
              <label key={key}>
                College email (automatic)
                <input
                  name="email"
                  type="email"
                  readOnly
                  value={
                    validRoll ? roll.toLowerCase() + '@' + config.domain : ''
                  }
                />
              </label>
            )
          const secret = /password/i.test(key)
          return (
            <label key={key}>
              {labels[key]}
              <input
                name={key}
                inputMode={key === 'code' ? 'numeric' : undefined}
                required
                type={secret ? 'password' : key === 'email' ? 'email' : 'text'}
                defaultValue={key === 'email' ? state?.email : undefined}
                autoComplete={
                  secret
                    ? login
                      ? 'current-password'
                      : 'new-password'
                    : key === 'code'
                      ? 'one-time-code'
                      : undefined
                }
                minLength={secret && !login ? 10 : 1}
                maxLength={
                  { email: 254, enrollmentNumber: 32, roomNumber: 16, code: 6 }[
                    key
                  ] || 80
                }
                pattern={
                  key === 'code' ? '[0-9]{6}' : !secret ? '.*\\S.*' : undefined
                }
              />
            </label>
          )
        })}
        {!login && fields.includes('password') && (
          <p>Use at least 10 characters.</p>
        )}
        {fields.includes('code') && (
          <p>
            Codes expire after five minutes. Wait one minute before requesting
            another.
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <button disabled={busy || (page === 'register' && !config)}>
          {busy
            ? 'Please wait…'
            : login
              ? 'Sign in'
              : page === 'register'
                ? 'Create account'
                : page === 'forgot-password'
                  ? 'Send code'
                  : 'Continue'}
        </button>
        {fields.includes('code') && (
          <button
            className="quiet"
            disabled={busy}
            formNoValidate
            value={page === 'verify-otp' ? 'resend-otp' : 'forgot-password'}
          >
            Resend code
          </button>
        )}
      </form>
      <nav>
        {page === 'verify-otp' && (
          <Link to="/register">Restart registration</Link>
        )}
        {login ? (
          <>
            <Link to="/register">Register as a student</Link>
            <Link to="/forgot-password">Forgot password?</Link>
          </>
        ) : (
          <Link to="/login">Back to sign in</Link>
        )}
      </nav>
    </section>
  )
}
