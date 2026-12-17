# CampusPass

CampusPass is a portfolio project for replacing paper hostel leave requests with student applications, warden decisions and verified gate movements.

**Phase 2** includes verified student registration, password recovery and protected account pages for three roles. Applications, QR verification, notifications and analytics are planned.

## Architecture

```mermaid
flowchart LR
  React[React 19 + Vite] -->|/api/auth and /api/health| API[Node + Express 5]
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

Start MongoDB Community locally on port 27017 or set MONGO_URI in server/.env to a MongoDB Atlas connection string with the campuspass database name. For Atlas, configure a database user and allow your development IP. Keep the URI private. The API creates User and OTP collections through Mongoose. A standalone MongoDB service is sufficient for this phase. Use a replica set when adding multi-document transactions in later phases.

Start the API and frontend in separate terminals from the root.

```powershell
npm.cmd --prefix server run dev
```

```powershell
npm.cmd --prefix client run dev
```

Open http://localhost:5173 to choose a portal. Stop each process with Ctrl+C.

## Configuration

Configure server/.env before starting the API. PORT defaults to 5000. CLIENT_URL must match the browser origin exactly, including the port. VITE_API_URL points to the API origin without a trailing slash. Restart the affected process after editing configuration. VITE_ variables are public. Keep secrets on the server only.

Set JWT_SECRET and OTP_SECRET to independent random values of at least 32 characters. Generate each separately with `node -p "require('crypto').randomBytes(48).toString('hex')"`. Set EMAIL_MODE=console for development. Leave EMAIL_DOMAIN empty or specify a domain such as college.edu. VITE_SOCKET_URL is reserved for later.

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

## Authentication walkthrough

1. Choose **New student** and register with a unique enrollment number. Use a password of at least ten characters (72 bytes maximum). Staff roles cannot be requested through registration.
2. In development, read the six-digit code in the API terminal. Only the console delivery service displays it. Do not share terminal output. Codes last five minutes and allow five attempts. Resend after one minute or restart registration after expiry.
3. Verify and sign in. Refresh to restore the account from the HttpOnly cookie. Use Forgot password to test a separate reset code.
4. For staff demos set WARDEN_PASSWORD and GUARD_PASSWORD to separate private passwords (12–72 ASCII characters) in server/.env. Run `npm.cmd --prefix server run seed` in development. Existing accounts are skipped. Select Warden for warden@campuspass.test (Hostel A) or Security for guard@campuspass.test.

The User model stores bcrypt hashes and a session version. Logout and password reset invalidate all current sessions for that account. OTP records hold a keyed digest and pending registration details including a password hash. Successful verification atomically removes the code before creating the student. Database cleanup runs asynchronously, so expiry is also checked in queries.

All paths below use /api/auth. POST requests require JSON, the configured browser Origin and X-CampusPass header set to 1. The client sends cookies with fetch. Roles come from MongoDB. JWT cookies expire after eight hours.

| Method | Paths | Purpose |
| --- | --- | --- |
| POST | /register, /verify-otp, /resend-otp | Begin and confirm student registration |
| POST | /login, /logout | Start or invalidate sessions |
| POST | /forgot-password, /reset-password | Request and consume a recovery code |
| GET | /me, /portal/:role | Read own profile or verify role access |

Production requires HTTPS, EMAIL_MODE=smtp, SMTP_HOST, SMTP_PORT, SMTP_FROM and any required SMTP_USER and SMTP_PASS. The local console mode is development only. Keep the frontend and API on the same site. The rate limiter is in memory and resets on restart. The integration test requires MongoDB on localhost port 27017 and creates and removes a unique test database. No real mail is sent.
