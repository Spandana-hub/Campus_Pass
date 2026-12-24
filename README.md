# CampusPass

**Hostel outpass management for students, wardens and security guards.**

[Hosted app](https://campuspass-3uki.onrender.com) · [Run locally](DEVELOPMENT.md#run-locally) · [Notification setup](ALERTS.md) · [Cloud deployment](CLOUD.md)

CampusPass tracks two separate events. A warden approves a trip, and a guard confirms when the student actually leaves. That distinction lets wardens see who is outside, who is due back soon and who is overdue.

> **Demo access** — This independent portfolio project models eight hostels at IIIT Allahabad (BH1–BH5 and GH1–GH3). The hosted app is restricted to a designated student and preconfigured staff. To try all three roles with fictional accounts, follow the [local walkthrough](DEVELOPMENT.md#demonstrate-a-complete-trip).

## How a trip works

| Step | Who | What happens |
| --- | --- | --- |
| 1. Apply | Student | Select a hostel, destination and travel dates. Evening trips default to 6:00–10:30 PM IST. Home visits can span several days. |
| 2. Review | Warden | Approve or reject requests for assigned hostels. The student receives the decision. |
| 3. Exit | Guard | Scan the exit QR, check the student's identity and confirm departure. The dashboard now shows the student as outside. |
| 4. Remind | CampusPass | Remind students who are still outside. At the deadline, alert the student and assigned warden if the student has not returned. |
| 5. Return | Guard | Verify a fresh entry QR. The system records the return, flags any delay and stops reminders. |

**Example** — A student leaves at 6:00 PM with an approved return time of 10:30 PM. If still outside, they receive reminders at **9:30, 10:00 and 10:15 PM**. Returning at 9:45 PM cancels the last two reminders and the overdue alert.

## Architecture

| Component | Responsibility |
| --- | --- |
| [React and Vite](client/src/pages) | Provide role-specific dashboards, display QR codes and scan them using the device camera. |
| [Node.js and Express](server/app.js) | Authenticate signed sessions, enforce role and hostel permissions, and validate requests. |
| [MongoDB and Mongoose](server/models) | Store accounts, trips, movement history and notifications. The hosted app uses MongoDB Atlas. |
| [Socket.IO](server/services/realtime.js) | Tell connected clients when to refresh their inbox or dashboard. |
| [Return alerts](server/services/deadlines.js) | Check approved deadlines every 30 seconds while the server runs. GitHub Actions provides a scheduled fallback. |
| [Web Push and Brevo](server/services/alerts.js) | Send optional device alerts and return emails. Cloud email is restricted to the designated student. |

## Data model

A **user** can request many **outpasses**. Each outpass keeps its own gate history, while each notification belongs to one recipient.

| Record | What it stores |
| --- | --- |
| User | Email, student enrollment or staff ID, role and hostel assignments |
| Outpass | Student reference, travel dates, warden decision, QR token hashes, movements, audit history and pending events |
| Notification | Recipient, related outpass, event type, message and read status |
| OTP | Temporary verification challenge, attempt count and expiry |
| Gate failure | Failed verification attempt, linked to a pass when identifiable |

### Why a second scan fails

Each QR code expires after five minutes. Generating a replacement invalidates the previous code. When a guard confirms a movement, [one conditional database update](server/controllers/gate.js) consumes the token and records the movement together. If two guards confirm the same code at once, only one confirmation can succeed.

## Explore the project

- [Developer guide](DEVELOPMENT.md) — installation, demo accounts, API routes and troubleshooting
- [Automated tests](DEVELOPMENT.md#verification) — authentication, simultaneous scans, permissions and live updates
- [Reminder tests](server/tests/deadlines.test.js) — timing, recipients and delivery behavior
- [Phone setup](ALERTS.md#delivery) — Web Push permissions and email preferences
