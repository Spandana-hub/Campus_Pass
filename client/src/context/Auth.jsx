import React, { createContext, useEffect, useState } from 'react'
import { api } from '../services/api'
export const Auth = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined)
  async function refresh() {
    const current = await api('me')
    setUser(current)
    return current
  }
  useEffect(() => {
    refresh().catch(() => setUser(null))
  }, [])
  return (
    <Auth.Provider value={{ user, setUser, refresh }}>
      {user === undefined ? 'Checking session…' : children}
    </Auth.Provider>
  )
}
