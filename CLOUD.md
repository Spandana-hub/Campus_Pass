# CampusPass hosting

One Render web service serves the React app, Express and Socket.IO over a single HTTPS origin. MongoDB Atlas holds a separate database. CampusPass is an independent student project. Use fictional hostel details. No public guest accounts or recruiter mode are included.

## Before hosting

1. With MongoDB on localhost, run `npm.cmd --prefix server test` and `npm.cmd --prefix server run test:cloud`. The cloud test uses a disposable local database, simulated HTTPS headers and a mock Brevo API. The optional manual GitHub workflow also builds the container.
2. Run `npm.cmd --prefix server run keys:cloud` **once** on your trusted PC. This creates a new private folder `%USERPROFILE%\.campuspass-cloud` and refuses to overwrite it. Keep the passwords in staff.txt in your password manager. Only the three settings in render.env belong on Render. Never commit either file. Restarting the service preserves existing staff passwords.
3. Create a dedicated Atlas cluster and database user with read/write access limited to campuspass_demo. Use the Atlas SRV URL with an encoded password and the exact suffix /campuspass_demo without query options. Allow only your service's outbound IP ranges. If Render provides them after service creation, add them in Atlas and retry the deployment.
4. In Brevo create a dedicated API key for transactional email. Use a verified sender you control. Do not reuse your SMTP login or key.

## Render

Connect the repository as a Blueprint using render.yaml. Review the free plan before creating the service. Enter these settings directly in Render.

| Variable | Source |
| --- | --- |
| CLOUD_MONGO_URI | Restricted Atlas connection string |
| CLOUD_STUDENT_EMAIL | Your single permitted college address |
| BREVO_API_KEY | Brevo HTTP API key |
| BREVO_SENDER | Verified sender email |
| CLOUD_JWT_SECRET, CLOUD_OTP_SECRET, CLOUD_STAFF_HASHES | Values from the private render.env file |

Render supplies PORT and RENDER_EXTERNAL_URL. For a custom domain set CLOUD_ORIGIN to its exact HTTPS origin without a trailing slash. Do not import server/.env. The cloud launcher never loads it. Use one instance behind a trusted TLS proxy that preserves Host, sets X-Forwarded-Proto, handles forwarded client IPs and supports WebSockets. Keep the internal port private. Automatic deployments are off.

## Verify

Check /api/health, then register the permitted student once using a new password. Local records and credentials are not imported. Only that mailbox receives registration and reset codes. The server provisions the eight fictional wardens and two guards at startup. Staff use their private credentials and have no email recovery. Test with separate browser profiles, including live updates and the iPhone camera. Never give out the owner's password or email codes.

Use the Render dashboard to stop the service or roll back if verification fails. The laptop and private phone commands are independent.

## Running the hosted demo

For routine use, open [CampusPass](https://campuspass-3uki.onrender.com). Before a presentation, check [API health](https://campuspass-3uki.onrender.com/api/health) for an online API and connected database. The laptop can remain off when using the hosted app from a phone.

The hosted Phase 9 deployment uses optional Web Push, restricted Brevo return emails and a GitHub Actions deadline check scheduled every five minutes. See [alert setup](ALERTS.md) for device permissions, secrets and scheduling limitations. A new deployment needs its own settings.

For application updates, push the tested commit to main and use Render's manual deployment controls. Verify the live commit and health endpoint afterward. Documentation-only changes need no deployment.
