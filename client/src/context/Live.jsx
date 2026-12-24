import React, { createContext, useContext, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { Auth } from './Auth'

export const Live = createContext(null)
export function LiveProvider({ children }) {
  const { user, setUser } = useContext(Auth)
  const [online, setOnline] = useState(false)
  const [revision, update] = useState(0)
  const [inbox, reload] = useState(0)
  useEffect(() => {
    const socket = io(
      ['mobile', 'cloud'].includes(import.meta.env.MODE) ? window.location.origin : import.meta.env.VITE_SOCKET_URL ||
        import.meta.env.VITE_API_URL ||
        'http://localhost:5000',
      { withCredentials: true, autoConnect: false, transports:['websocket','polling'],tryAllTransports:true },
    )
    const refresh = () => update((n) => n + 1)
    const notify = () => reload((n) => n + 1)
    socket.on('connect', () => {
      setOnline(true)
      refresh()
      notify()
    })
    socket.on('dashboard:update', refresh)
    socket.on('notification:new', notify)
    socket.on('notification:read', notify)
    socket.on('disconnect', (reason) => {
      setOnline(false)
      if (reason === 'io server disconnect') setUser(null)
    })
    socket.on('connect_error', (err) => {
      setOnline(false)
      if (err.message === 'Sign in required') setUser(null)
    })
    const resume=()=>{if(document.visibilityState==='visible'){
      if(!socket.connected)socket.connect()
      else {refresh();notify()}
    }}
    document.addEventListener('visibilitychange',resume)
    socket.connect()
    return () => {
      document.removeEventListener('visibilitychange',resume)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [user._id, setUser])
  return (
    <Live.Provider value={{ online, revision, inbox }}>
      {children}
    </Live.Provider>
  )
}
