# CampusPass

CampusPass is a portfolio project for replacing paper hostel leave requests with student applications, warden decisions and verified gate movements.

**Phase 6** includes verified accounts, student applications, warden reviews, gate scanning and movement records. Dashboards update live and students and wardens have persistent notifications. Wardens can review analytics, movements and audit history.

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

Start MongoDB Community locally on port 27017 or set MONGO_URI in server/.env to a MongoDB Atlas connection string with the campuspass database name. For Atlas, configure a database user and allow your development IP. Keep the URI private. The API creates User, OTP and Outpass collections through Mongoose. A standalone MongoDB service is sufficient for this phase. Use a replica set when adding multi-document transactions in later phases.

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

Set JWT_SECRET and OTP_SECRET to independent random values of at least 32 characters. Generate each separately with `node -p "require('crypto').randomBytes(48).toString('hex')"`. Set EMAIL_MODE=console for development. Leave EMAIL_DOMAIN empty or specify a domain such as college.edu. VITE_SOCKET_URL points to the same server as VITE_API_URL (default http://localhost:5000).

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

Production requires HTTPS, EMAIL_MODE=smtp, SMTP_HOST, SMTP_PORT, SMTP_FROM and any required SMTP_USER and SMTP_PASS. The local console mode is development only. Keep the frontend and API on the same site. The rate limiter is in memory and resets on restart. Each integration test requires MongoDB on localhost port 27017 and creates and removes a unique test database. No real mail is sent.


## Phase 3 — Outpasses

Use separate browser profiles for a student registered in Hostel A and the seeded warden. Choose New outpass, enter future travel times and submit. In Review requests, open the ID, enter optional remarks and confirm Approve or Reject. The student detail page updates automatically. An approved request can be revoked from History. Approval and revocation retain separate remarks and timestamps.

| Method | Path | Access |
| --- | --- | --- |
| GET | /api/outpasses | Own records for students or assigned hostels for wardens |
| GET | /api/outpasses/:id | Same scope, using the public CP identifier |
| POST | /api/outpasses | Students submit departureDate, returnDate, purpose and destination |
| PATCH | /api/outpasses/:id/status | Wardens send status (approved, rejected or revoked) and optional remarks |

Use the same cookie, JSON, Origin and X-CampusPass protections as authentication for writes. Dates use UTC ISO strings from toISOString(). The browser displays local time and the API computes duration in minutes. Pending and approved trips block overlapping dates. Back-to-back intervals are allowed.

The Outpass model keeps movement separate from approval. An embedded audit array records each successful change in the same atomic document write. An update must match the assigned hostel and expected previous status. Revoking permission preserves any outside movement state for later entry. See Phase 4 for gate verification.

Run a single API process. A per-student in-memory guard serializes the overlap check and creation by rejecting simultaneous submissions. Multiple API instances would need database-level coordination. Lists are filtered in the browser after server authorization, which suits small demo datasets. Counts refresh on authorized events and reconnection.

Run npm.cmd --prefix server test with local MongoDB running. The outpass test creates temporary accounts in a disposable database, exercises permissions, overlapping applications, simultaneous submissions and approvals, rejection, revocation and audit history, then removes that database.


## Phase 4 — Gate verification

1. Submit a trip starting a few minutes from now and approve it as the assigned warden. Use separate browser profiles to keep sessions independent.
2. Open the approved student record and choose Generate exit QR. Only present the code to the guard. Exit confirmation is permitted from departure up to (excluding) expected return.
3. Sign in through Security with guard@campuspass.test and the local GUARD_PASSWORD. Scan using a camera on localhost or HTTPS, or paste the manual code from the student ticket. Compare the preview with the physical student ID. A QR code alone cannot establish identity.
4. Confirm exit and generate a new entry QR. Confirm entry using the same guard flow. Late returns remain valid and are marked late. Revocation invalidates the current code. A student already outside can generate a fresh return code.

| Method | Endpoint | Behavior |
| --- | --- | --- |
| POST | /api/outpasses/:id/qr | Owner sends purpose exit or entry. Returns image, manual token and expiry. |
| POST | /api/guard/verify-qr | Guard sends token to preview, then token and confirm=true to revalidate and record. |
| GET | /api/guard/summary | Guard's confirmation count, latest ten movements and five recent failures. |

Each code contains 32 random bytes encoded as base64url. MongoDB keeps SHA-256 hashes. Only the active hash is eligible, and a new code supersedes the previous one. Each expires after five minutes. The student view can still display an invalidated image until refreshed. The server checks every scan.

Token history and movements are embedded in the outpass. MongoDB checks identity, token, time and movement state in the same conditional update that consumes the token, records the movement and appends audit events. Only one concurrent confirmation can match. A partial unique index prevents two outside trips for one student. Failed checks use GateFailure records, including attempts without an identifiable outpass. No replica set is required for these single-document writes.

The integration test covers replacements, expiry, early exit, simultaneous scans, revoked codes, invalid sequences and late re-entry. Run npm.cmd --prefix server test with MongoDB running. Embedded history grows with replacements and should be bounded or archived before large-scale use.


## Phase 5 — Live dashboards and notifications

Socket.IO shares the Express HTTP server. Use localhost for both origins in development and match CLIENT_URL exactly. No second server or messaging service is needed.

1. Open the student and warden dashboards in separate browser profiles. Check that both show Live.
2. Submit an application. Wardens assigned to that hostel get an alert. Approve or reject it and check the student bell. Revocation also alerts the student.
3. Confirm exit and return as a guard. The student and assigned wardens receive movement notifications. The confirming guard's summary updates across their sessions.
4. Close the student tab before another decision, then sign back in to check offline delivery. Open a notification to see the application, mark one read or mark all read.

The server checks the browser origin, HttpOnly JWT cookie, account version and verification status during connection. Only the server assigns user and warden hostel rooms. Logout and password reset disconnect the account's sessions. The client removes listeners when leaving the portal.

Each successful application change writes a pending event in the same MongoDB update. The server saves one Notification per recipient, outpass and event type. It retries outstanding events every 30 seconds. Repeated delivery cannot reset read state. Socket events dashboard:update, notification:new and notification:read trigger authorized REST requests. Reconnection fetches current records. No raw QR or student profile is broadcast.

| Method | Endpoint | Result |
| --- | --- | --- |
| GET | /api/notifications | Current user's notifications, newest first |
| PATCH | /api/notifications/:id/read | Mark one owned notification as read |
| PATCH | /api/notifications/read-all | Mark all owned notifications as read |

Use the existing authenticated JSON request headers and an empty JSON object for PATCH. Run npm.cmd --prefix server test for room isolation, offline recovery, read permissions and session invalidation. This single-process demo fetches the full inbox. No browser push service is used when the app is closed.


## Phase 6 — Analytics and history

Sign in as a warden and choose Analytics. The seven daily exit and entry totals include today in India Standard Time. Application totals cover all dates for assigned hostels, including hostels with no applications. Approval rate is approved divided by approved plus rejected. Pending and revoked passes are excluded. With no decisions the rate is unavailable.

Outside includes revoked passes when the student has already exited. Overdue means the expected return has passed and entry has not been recorded. Returned counts distinct students with a completed trip who are currently inside. The outside list is ordered by expected return. Reports reload on dashboard events, manual refresh and every minute.

| GET endpoint | Access |
| --- | --- |
| /api/analytics/overview | Warden, assigned hostels |
| /api/movements | Student's own trips or warden's assigned hostels |
| /api/audit-logs | Warden, assigned hostels only |

History accepts search (student name, enrollment or pass ID, plus actor name or employee ID for audit), id (exact outpass ID), hostel (assigned wardens only), action, from, to and page. Dates are inclusive YYYY-MM-DD in India time. Pages contain ten records, newest first. Example request follows.

    GET /api/movements?action=entry&hostel=Hostel%20A&page=1

Movements come from the immutable movement entries in each outpass. Students do not receive guard identity. The audit feed combines application events with gate failures using the authorized outpass ID. Unknown scans cannot be assigned to a hostel and are excluded. Reports expose no token hashes or passwords. There are no audit edit or delete endpoints.

Run npm.cmd --prefix server test to verify report totals, filter validation, late entries, authorization and pagination. The demo calculates the overview in the API process from selected records. For large deployments, move summaries into database aggregation and paginate the outside list.
