export async function api(path, body) {
  const base = import.meta.env.VITE_API_URL || 'http://localhost:5000'
  const response = await fetch(base + '/api/auth/' + path, {
    credentials: 'include',
    ...(body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CampusPass': '1' },
      body: JSON.stringify(body),
    }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Request failed')
  return data
}
