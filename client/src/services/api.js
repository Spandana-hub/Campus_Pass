export async function request(path, body, method = 'POST') {
  const base = ['mobile', 'cloud'].includes(import.meta.env.MODE) ? '' : import.meta.env.VITE_API_URL || 'http://localhost:5000'
  const response = await fetch(base + '/api/' + path, {
    credentials: 'include',
    ...(body && {
      method,
      headers: { 'Content-Type': 'application/json', 'X-CampusPass': '1' },
      body: JSON.stringify(body),
    }),
  })
  // A sleeping or restarting host can return an HTML gateway page.
  // Never automatically repeat a submission that may already have succeeded.
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(
      'CampusPass is temporarily unavailable. Wait a minute, then refresh to check the status before trying again.',
    )
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Request failed')
  return data
}

export const api = (path, body) => request('auth/' + path, body)
