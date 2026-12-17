# CampusPass

CampusPass is a portfolio project for replacing paper hostel leave requests with student applications, warden decisions and verified gate movements.

**Phase 1** provides a live connectivity page. Authentication, outpass records, QR verification, notifications and analytics are planned for later phases.

## Architecture

```mermaid
flowchart LR
  React[React 19 + Vite] -->|GET /api/health| API[Node + Express 5]
  API -->|Mongoose 9| DB[(MongoDB)]
```

- `client/index.html` loads `src/main.jsx`. React renders `src/App.jsx` using plain CSS from `src/styles.css`.
- `server/server.js` loads environment variables and starts an HTTP listener on loopback.
- `server/app.js` defines middleware and routes. Keeping it separate lets tests use a random port.
- `server/config/database.js` connects to MongoDB and retries failed initial connections after ten seconds.
- `server/tests` contains Node tests.

## Local setup

Use Node 24 with npm. From the project root in PowerShell, run these commands on a fresh checkout. Skip the copy commands if you already have local configuration.

```powershell
npm.cmd --prefix server ci
npm.cmd --prefix client ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

Start MongoDB Community locally on port 27017 or set MONGO_URI in server/.env to a MongoDB Atlas connection string with the campuspass database name. For Atlas, configure a database user and allow your development IP. Keep the URI private. Phase 1 needs no collections or seed data. A standalone MongoDB service is sufficient for this phase. Use a replica set when adding multi-document transactions in later phases.

Start the API and frontend in separate terminals from the root.

```powershell
npm.cmd --prefix server run dev
```

```powershell
npm.cmd --prefix client run dev
```

Open http://localhost:5173 and press **Check again** after starting MongoDB. Stop each process with Ctrl+C.

## Configuration

The defaults work without .env files for local development. PORT defaults to 5000. CLIENT_URL must match the browser origin exactly, including the port. VITE_API_URL points to the API origin without a trailing slash. Restart the affected process after editing configuration. VITE_ variables are public. Keep secrets on the server only.

JWT_SECRET, OTP_SECRET, EMAIL_MODE, SMTP settings and VITE_SOCKET_URL are reserved for upcoming phases. No email credentials are needed.

## API and tests

GET /api/health is public and reports Mongoose connection state. HTTP 200 returns `{"api":"online","database":"connected"}`. HTTP 503 returns `{"api":"online","database":"unavailable"}`. This checks connection state only, without writing data. If the request fails entirely the UI shows API offline and database unknown.

```powershell
npm.cmd --prefix server test
npm.cmd --prefix client run build
curl.exe -i http://localhost:5000/api/health
```

The automated test checks the disconnected response, CORS header and missing route handling without requiring a database. The curl command needs the API running. The production build goes to client/dist. This setup is intended for local development.


### This Windows workspace

The local MongoDB binary and persistent data are in the Git-ignored .mongodb directory. After a reboot, run `npm.cmd --prefix server run db` from the project root in a separate terminal before starting the API. This command requires the local binary at .mongodb/mongod.exe. Fresh checkouts can use MongoDB Community or Atlas as described above.
