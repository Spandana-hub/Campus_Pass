# CampusPass

[Open CampusPass](https://campuspass-3uki.onrender.com) · [Return reminders and alert settings](ALERTS.md) · [Cloud setup](CLOUD.md)

CampusPass is a MERN application for managing hostel leave. It replaces a paper approval slip with a request, a recorded warden decision and two one-time gate checks. Wardens can see who has permission to leave and who is actually outside.

## Hosted demo

The hosted app runs on Render with MongoDB Atlas. Open the link on a phone or laptop without starting local services, connecting to Tailscale or redeploying. Allow a minute for [Render to wake up](https://render.com/docs/free) after inactivity.

The live demo restricts registration and password recovery to one designated student. Staff credentials are private. For a walkthrough, use separate browser profiles for the student, assigned warden and guard. To try the workflow with your own fictional accounts, follow the local setup below.

1. Submit an evening trip (6 PM–10:30 PM IST by default) or select a later return date for a home visit.
2. Approve the request as the assigned warden. During the approved window, verify the exit QR and confirm departure as the guard.
3. Check the student and warden inboxes. While the student is outside, reminders follow the approved return time. At the deadline, both receive an overdue alert.
4. Verify a fresh entry QR and confirm return. Check the movement history and the student's on-campus status.

CampusPass is an independent portfolio demo inspired by IIIT Allahabad. Use fictional student records and a unique demo password. Registration matches IIB (IT-BI), IEC (ECE) or IIT (IT), a four-digit year and three digits to the exact email prefix at @iiita.ac.in. This validates format and consistency only. Console OTP cannot verify mailbox ownership or enrollment. This project has no connection to an official college account system.

| Portal | What you can do |
| --- | --- |
| Student | Verify an account, request leave, track decisions, show an exit or return QR, read alerts and view personal movement history |
| Warden | Review assigned hostels, approve, reject or revoke permission, check overdue trips and search movement and audit records |
| Security | Scan a QR or enter a token, compare student details with an ID card, confirm a movement and review your recent checks |

## Run locally

Use Node.js 24 with npm and MongoDB Community. The examples use PowerShell from the project root. On macOS or Linux use `npm` in place of `npm.cmd`. Chrome is needed only for the optional browser test.

### First installation

```powershell
git clone https://github.com/Spandana-hub/Campus_Pass.git
cd Campus_Pass
npm.cmd --prefix server ci
npm.cmd --prefix client ci
npm.cmd --prefix server run setup
```

Setup creates `server/.env` from the example, generates independent signing and OTP secrets and a random guard password. It leaves existing settings untouched. The client uses local defaults without an environment file.

### Start the services

1. **MongoDB** — run the following in terminal one. If MongoDB responds on port 27017, the command exits successfully. Otherwise it launches the workspace copy of `mongod.exe` on Windows or `mongod` from PATH, storing data in the ignored `.mongodb/data` folder. The repository does not distribute MongoDB. Leave the terminal open if it started a database.

```powershell
npm.cmd --prefix server run db
```

2. **API** — in terminal two, seed staff once and start the backend. The seed command skips existing staff and only runs in development. Keep this terminal visible for OTPs.

```powershell
npm.cmd --prefix server run seed
npm.cmd --prefix server run dev
```

3. **React** — in terminal three, start Vite.

```powershell
npm.cmd --prefix client run dev
```

Open [CampusPass](http://localhost:5173). The [health endpoint](http://localhost:5000/api/health) should return HTTP 200 and `database: connected`. A 503 means the API is reachable while Mongoose is disconnected. Initial connection failures retry after ten seconds. Stop processes you started with Ctrl+C.

For Atlas, set `MONGO_URI` to a private connection string including a database name. Configure an Atlas database user and network access. Skip the local database startup for the app. Automated tests still require local MongoDB.

## Demonstrate a complete trip

Use separate browser profiles for the three roles. Tabs in one profile share a login cookie.

| Role | Email | Password |
| --- | --- | --- |
| Student | Enter a fictional enrollment such as IEC2024001. Email is generated automatically. | Choose at least ten characters |
| Boys' hostel wardens | bh1.warden@campuspass.test through bh5.warden@campuspass.test | BH1_WARDEN_PASSWORD through BH5_WARDEN_PASSWORD |
| Girls' hostel wardens | gh1.warden@campuspass.test through gh3.warden@campuspass.test | GH1_WARDEN_PASSWORD through GH3_WARDEN_PASSWORD |
| Second guard | guard2@campuspass.test | GUARD_02_PASSWORD |
| Guard | guard@campuspass.test | GUARD_PASSWORD in server/.env |

1. Register a student in **BH1** and sign in as bh1.warden@campuspass.test in the warden profile. Read the six-digit code from the API terminal. Console mode sends no email. Use the latest code within five minutes. Resend after one minute or restart registration after expiry.
2. Sign in as the student and submit a trip starting two minutes from now with a later return. Check the duration. Open the warden portal and find the pending request or its notification.
3. Open the pass, add remarks and approve. Check the student's updated status and bell. To test offline delivery, close the student's tab before making a decision and reopen it afterward.
4. Near departure, generate an exit QR. In the guard portal, allow camera access on localhost or HTTPS. For a one-computer demo, expand **Manual verification code** and paste it into the guard form. Wait until departure to check the code.
5. Compare the preview with the physical student ID and confirm exit. Rechecking that code should report that it has already been used. The student now appears outside.
6. Generate a new entry QR and confirm the return. Look for both movements, the warden's analytics and the audit trail. To see a late return, wait until the expected return has passed before confirming entry.

### Institute-managed staff

Only students self-register. The development operator manages fictional staff in [the roster](server/config/staff.js). Each BH hostel has a male warden and each GH hostel has a female warden. Assignment is checked during provisioning. Authorization uses the signed-in role and assigned hostel. Student hostel selection is self-reported for the demo.

To add a staff account, add a unique entry to the roster and rerun the seed command. It appends generated passwords for new accounts to the ignored server/.env and leaves existing records unchanged. Never publish these values. Existing Hostel A demo records remain accessible with the original account. For an institute deployment, use verified enrollment records and individual staff invitations instead of local demo passwords.

### Common setup issues

- **No OTP email** — console delivery prints only in the backend terminal. Do not share that terminal or its logs.
- **Database lock** — use the running database. Do not remove the lock file or start another process against the same data directory.
- **Login or live connection fails** — check the API health endpoint and exact origins. Use localhost consistently. If Vite moves to a different port, free the configured port or update CLIENT_URL and restart the backend.
- **No pending request** — compare the student's hostel spelling with the warden's assigned hostels. Check the history for an existing decision.

## Architecture

```mermaid
flowchart LR
  UI[React and Vite] -->|fetch and HttpOnly cookie| HTTP[Express API]
  HTTP -->|Mongoose| DB[(MongoDB)]
  HTTP --> OTP[Console or SMTP]
  HTTP -->|After writes| IO[Socket.IO on same server]
  IO -->|Authorized room events| UI
```

React Router and Context handle navigation and session state. Plain CSS draws the charts. Node.js provides crypto, Express handles JSON requests, bcryptjs hashes passwords, jsonwebtoken signs sessions and Nodemailer supports optional SMTP. The server generates QR images with qrcode. The browser decodes frames locally using jsQR.

| Location | Start here |
| --- | --- |
| [Client entry](client/src/App.jsx) | Routes, role checks and portal selection |
| [Context](client/src/context) and [services](client/src/services) | Authentication, live reconnects and credentialed fetch |
| [Pages](client/src/pages) | Forms, dashboards, QR display, scanning, inbox and reports |
| [Server entry](server/server.js) and [app](server/app.js) | HTTP server, middleware and error handling |
| [Routes](server/routes) and [controllers](server/controllers) | Access rules and business logic |
| [Models](server/models) and [services](server/services) | Database schemas, OTPs, audit creation and real-time delivery |
| [Scripts](server/scripts) and [tests](server/tests) | Local setup, demo users, browser checks and API tests |

### Data model

```mermaid
erDiagram
  USER ||--o{ OUTPASS : requests
  USER ||--o{ NOTIFICATION : receives
  OUTPASS ||--o{ QR_TOKEN : embeds
  OUTPASS ||--o{ MOVEMENT : embeds
  OUTPASS ||--o{ AUDIT_EVENT : embeds
  OUTPASS ||--o{ PENDING_EVENT : embeds
  OUTPASS o|--o{ GATE_FAILURE : identifies
```

- **User** stores unique email, student enrollment or staff ID, bcrypt hash, role, hostel assignments and session version. Public registration always creates a student.
- **OTP** holds a pending registration or reset challenge by email and purpose. Codes use a keyed digest, five-attempt limit and explicit expiration. A TTL index cleans up old records. Successful verification consumes the challenge.
- **Outpass** stores identity references, travel times, duration in minutes, destination, purpose, decisions and movements. All statuses share one collection. A pending request becomes approved or rejected. Revocation preserves the original decision and any exit record.
- **Notification** stores one read state per user, outpass and event type. **GateFailure** stores failed checks separately, including scans that cannot be tied to an outpass. The failure schema is in [gate.js](server/controllers/gate.js).

### Why a second scan fails

The QR contains 32 random bytes encoded as an opaque string. Only hashes are persisted. Each ticket lasts five minutes. Generating a replacement supersedes the prior hash. The guard first previews the identity. Confirmation rechecks the active hash, expiry, movement sequence, student reference and exit authorization in the database write.

The same conditional update clears the active hash, records token use, changes movement state and appends a movement, audit events and a pending notification event. Only one concurrent confirmation can succeed. A partial unique index allows one outside trip per student. This single-document design works with standalone MongoDB. One-time codes can be shared before use, so guards still need an identity check.

Exit is allowed from departure until just before expected return. Entry requires an earlier exit. Late returns remain valid. Revocation invalidates the current code, but an outside student can generate a fresh entry ticket.

### Live updates and reports

Socket.IO validates the origin, signed cookie, account version and verification status. The server assigns private user rooms and warden hostel rooms. Successful changes trigger notification upserts. Outstanding events retry every 30 seconds. Dashboard and inbox events prompt REST refetches, including on reconnect. Logout and password reset invalidate existing sessions.

The warden overview shows all-time application counts and seven days of movement totals in India time. Approval rate is approved divided by approved plus rejected. Pending and revoked records are excluded. Returned counts distinct students with completed trips who are currently inside. Overdue means outside beyond the expected return. Reports reload on live changes and every minute. Audit results include only events linked to authorized hostels. Unknown scans stay out of hostel reports.

## Configuration

See [server defaults](server/.env.example) and [client defaults](client/.env.example). Restart the affected service after edits.

| Settings | Purpose |
| --- | --- |
| NODE_ENV, PORT, CLIENT_URL | Development, 5000 and http://localhost:5173 by default |
| MONGO_URI | Defaults to mongodb://127.0.0.1:27017/campuspass |
| JWT_SECRET, OTP_SECRET | Distinct private values of at least 32 characters |
| EMAIL_DOMAIN | Exact student registration domain without @. Defaults to iiita.ac.in even when blank |
| EMAIL_MODE | console for local testing or smtp for actual delivery. Production rejects console mode |
| SMTP_HOST, SMTP_PORT, SMTP_FROM, SMTP_USER, SMTP_PASS | SMTP relay, port, verified sender and credentials. Port 587 uses STARTTLS |
| Per-hostel warden and guard password keys | Development seed passwords. Changing them does not reset existing accounts |
| VITE_API_URL, VITE_SOCKET_URL | Public API and socket origins. Keep secrets out of all Vite settings |

## REST API

Paths below are relative to `/api`. Requests that change data require the configured Origin, JSON content type and `X-CampusPass: 1`. Send cookies with fetch using `credentials: 'include'`. The session cookie is HttpOnly, SameSite Strict and secure in production. The server checks the role on the user record. Errors return a JSON error message.

| Method | Path | Input or result |
| --- | --- | --- |
| GET | /health | API and database state |
| GET | /auth/registration-config | Student domain, hostel options and console mode flag |
| GET | /auth/hostels | Hostel codes grouped by residence type |
| POST | /auth/register | name, email, enrollmentNumber, hostel, roomNumber, password, confirmPassword |
| POST | /auth/verify-otp, /auth/resend-otp | email and code for verification, email for resend |
| POST | /auth/login, /auth/logout | email, password and role for login, empty object for logout |
| POST | /auth/forgot-password, /auth/reset-password | email to start, then email, code, password and confirmPassword |
| GET | /auth/me, /auth/portal/:role | Current profile or role check |
| GET | /outpasses, /outpasses/:id | Own or assigned-hostel records using CP identifier |
| POST | /outpasses | Student sends departureDate and returnDate as UTC ISO strings, purpose and destination |
| PATCH | /outpasses/:id/status | Warden sends status and optional remarks |
| POST | /outpasses/:id/qr | Owner sends purpose exit or entry |
| POST | /guard/verify-qr | Guard sends token for preview, then token and confirm=true |
| GET | /guard/summary | Guard's counts, recent movements and failures |
| GET | /notifications | Own inbox |
| PATCH | /notifications/:id/read, /notifications/read-all | Mark one or all read |
| GET | /analytics/overview | Warden totals, hostel breakdown, chart and outside list |
| GET | /movements, /audit-logs | Own or assigned movements. Audit access is warden-only |

History accepts `search`, `id` (exact outpass ID), `hostel` (assigned wardens), `action`, `from`, `to` and `page`. Dates use inclusive YYYY-MM-DD in India time. Results contain ten records per page, newest first.

## Verification

Run from the repository root with local MongoDB available. Tests create disposable databases with unique names and remove them afterward.

```powershell
npm.cmd --prefix server test
npm.cmd --prefix server run e2e
npm.cmd --prefix client run build
```

| Check | Coverage |
| --- | --- |
| [Authentication](server/tests/auth.test.js) and [health](server/tests/health.test.js) | OTP errors, limits and expiry, password recovery, role checks, session invalidation, CORS and database downtime |
| [Outpasses](server/tests/outpasses.test.js) | Ownership, overlapping requests, conflicting reviews, revoked and expired tokens, simultaneous scans, late return, privacy, pagination and statistics |
| [Real time](server/tests/realtime.test.js) | Room isolation, offline recovery, read permissions and reconnects |
| [Chrome acceptance run](server/scripts/browser.js) | Registration through return, duplicate scan rejection, live notifications, audit search and reporting across three sessions |

The browser test uses Playwright Core with installed Chrome on ports 5184 and 5014. It moves only the synthetic trip's departure into the past to avoid waiting. A simulated video stream carries the generated QR image. Manual input covers return. The test checks page width at 320, 390, 768 and 1280 pixels. Physical camera performance and SMTP delivery require separate manual testing.

## Limits and future improvements

- Use one API process. Overlap protection and rate limiting use process memory. Multiple instances need coordinated writes and socket delivery.
- Local console OTP demonstrates the flow without proving ownership of a real mailbox. Use approved sender settings and a verified student roster before any institutional trial.
- Embedded history grows with QR replacements. Plan retention and archival, server-side pagination for application lists and inboxes, and database-level analytics for larger datasets.
- Device alerts require permission and delivery is best effort. The demo has no institutional sign-on or independent security assessment. Before institutional use, review privacy, access controls, backups, monitoring and recovery procedures.


### Restricted Brevo testing

For local development, set EMAIL_MODE=restricted and OTP_TEST_EMAIL to a single authorized enrollment address in server/.env. The recipient stays server-side. Other users receive terminal codes. The selected recipient uses Brevo SMTP on port 587 with STARTTLS for registration, resends and recovery. A failed delivery never prints that code. Production rejects this mode.

Set SMTP_USER to the Brevo SMTP login, SMTP_PASS to the SMTP key and SMTP_FROM to a verified bare sender address. Run npm.cmd --prefix server run check:brevo to verify authentication without sending mail. Restart the API, then request a new code. Changing delivery channels invalidates the old code. Switch back to EMAIL_MODE=console and restart to disable email. EMAIL_MODE=smtp enables general delivery and is unsuitable for this restricted demo.

## Test on Android or iPhone

Connect both devices to the same trusted private Wi-Fi. From the repository root, run `npm.cmd --prefix server run db` in PowerShell. In a second terminal run `npm.cmd --prefix server run mobile`. Keep MongoDB and the mobile server running. Open the printed URL on both devices or scan the terminal QR with your phone. Use different devices or separate browser profiles for different roles.

The default demo uses unencrypted HTTP on port 5443. Anyone who can reach the port can access the sign-in page. Use fictional data and throwaway passwords only. Each run starts a separate local database with the usual staff emails and a temporary staff password printed in that terminal. Register a demo student such as IIB2024001 and read the OTP in that terminal. No Brevo messages are sent. Use Scan QR from photo or manual entry if live camera access is blocked. Stop with Ctrl+C to clean up the temporary database. Forced shutdown may leave temporary data behind.

If the wrong network adapter is selected, set `$env:MOBILE_HOST` to the PC's private Wi-Fi IPv4 address before starting. Only allow private network firewall access. No MongoDB port sharing is needed.

For existing accounts and the configured email mode, set both MOBILE_CERT and MOBILE_KEY to paths outside the repository for a trusted TLS certificate and private key covering that IP. This serves the configured database through the app over HTTPS. Use only on an authorized network and never bypass certificate warnings. Use the same mobile server URL for all participants so live updates reach everyone.

## Use your existing account on Android or iPhone

Install [Tailscale](https://tailscale.com/download) on Windows and your phone. Connect both using the same personal Tailscale login. Use an untagged PC with MagicDNS enabled. The Tailscale login controls access to the site. Your CampusPass login stays the same.

From the project root start MongoDB with `npm.cmd --prefix server run db`. In another PowerShell window run `npm.cmd --prefix server run phone`. Follow Tailscale Serve's HTTPS setup link if prompted. Wait for Serve to confirm the address, then scan the terminal QR code or open the printed HTTPS address on your phone. Use that address on the laptop too for shared real-time updates. Keep the PC awake and the command running. Stop with Ctrl+C.

This mode uses the main database and restricted Brevo settings from server/.env. Sign in without registering again. Only OTP_TEST_EMAIL receives mail for registration and password recovery. Other demo codes appear in the phone server terminal. This command requires a private Tailscale Serve proxy on HTTPS port 8443 and binds the app to loopback. Do not use Funnel. The separate mobile command still creates a temporary HTTP demo with no email delivery.
