import test from 'node:test'
import assert from 'node:assert/strict'
import app from '../app.js'

test('reports database downtime and restricts browser origin', async (t) => {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  const response = await fetch(base + '/api/health', {
    headers: { Origin: 'https://example.org' },
  })
  assert.equal(response.status, 503)
  assert.equal(
    response.headers.get('access-control-allow-origin'),
    process.env.CLIENT_URL || 'http://localhost:5173',
  )
  assert.deepEqual(await response.json(), {
    api: 'online',
    database: 'unavailable',
  })
  assert.equal((await fetch(base + '/missing')).status, 404)
})
