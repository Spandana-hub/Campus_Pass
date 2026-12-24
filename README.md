# CampusPass

**A hostel outpass system for students, wardens and security guards**

[Student dashboard](#student-dashboard) · [Warden dashboard](#warden-dashboard) · [Security guard dashboard](#security-guard-dashboard) · [Architecture](#architecture) · [Hosted app](https://campuspass-3uki.onrender.com)

A student has permission to leave at 6 PM. At 6:03 PM, is she outside campus? CampusPass keeps the warden's approval separate from the guard's exit confirmation. Until the guard confirms the exit, the student still appears on campus.

The three portals share one trip record across **eight hostels** (BH1–BH5 and GH1–GH3). Each role sees the information it needs to request leave, review a trip or verify a movement.

> **No login needed for this walkthrough.** These screenshots show the running application with fictional accounts and simulated times. CampusPass is an independent portfolio project inspired by IIIT Allahabad. The hosted app restricts access to designated accounts. [Run it locally](DEVELOPMENT.md#run-locally) to try all three roles.

## Follow one trip

Asha, a student in GH1, wants to visit family in Civil Lines. Follow the same outpass ID across the screenshots to see how each decision changes her status. All times are in IST.

### Student dashboard

**1. Register and sign in.** A student enters an enrollment number, selects a hostel and provides a room number. CampusPass derives the college email address from the enrollment number. The student completes OTP verification and signs in through the Student portal. Wardens and guards use preconfigured staff accounts.

**2. Request an outpass.** Asha selects **New outpass**, enters the purpose and destination, and checks the dates. The form defaults to 6:00–10:30 PM and calculates the duration. For a multi-day home visit, she can choose a later return date. The server checks for overlapping active requests before accepting the application.

<details>
<summary>View the completed application form</summary>

![New outpass form showing a four-and-a-half-hour family visit to Civil Lines](docs/screenshots/apply.png)

</details>

**3. Track the decision.** The request starts as **Pending**. Asha can open the pass from **Recent applications** or check the notification bell. The screenshot shows her dashboard after approval. Notice that the pass is **Approved** while her location still reads **On campus**.

![Student dashboard showing one approved outpass and an on-campus status](docs/screenshots/student.png)

### Warden dashboard

**4. Find the request.** The GH1 warden sees Asha's pending application in **Recent applications**. The server limits the warden's access to assigned hostels. The **Outside** and **Overdue** counters track actual movement separately from application decisions.

![GH1 warden dashboard with one pending request, zero students outside and zero overdue](docs/screenshots/warden.png)

**5. Review and decide.** The warden opens the outpass ID to check the student, room, destination, purpose and time window. The warden can add remarks and select **Approve** or **Reject**. The student receives the decision through the inbox. A rejected request cannot generate an exit QR.

<details>
<summary>View the warden’s review screen and decision controls</summary>

![Warden review showing trip details, optional remarks and approval and rejection buttons](docs/screenshots/review.png)

</details>

### Security guard dashboard

**6. Verify the exit.** At 6:05 PM, Asha opens the approved pass and generates an exit QR. The guard scans it with a camera, uploads a QR image or enters the manual code. CampusPass displays a preview so the guard can compare the name, enrollment number and hostel with the student's physical ID.

**7. Confirm departure.** The screenshot shows the moment before confirmation. Selecting **Confirm exit** records the time, consumes the code and changes Asha's status to **Outside campus**. The student and warden receive an exit notification. The guard can also monitor upcoming deadlines, overdue trips and recent failed checks.

<p align="center">
  <img src="docs/screenshots/guard.png" width="460" alt="Security guard dashboard showing the student identity preview and Confirm exit button">
</p>

### Return reminders

**8. Monitor the approved deadline.** The server checks trips that have a confirmed exit and no recorded return. For Asha's 10:30 PM deadline, these are the alerts she would receive if she stayed outside.

| Time | Event | Recipient |
| --- | --- | --- |
| 9:30 PM | One hour remaining | Student |
| 10:00 PM | 30 minutes remaining | Student |
| 10:15 PM | 15 minutes remaining | Student |
| 10:30 PM | Return overdue | Student and assigned warden |

The schedule follows the approved return date and time, including multi-day trips. The inbox keeps a history. Users can enable device alerts, and the designated cloud student can opt into return emails. [Set up notifications](ALERTS.md)

### Return and reporting

**9. Record the return.** Asha returns early at 6:52 PM. She generates a fresh entry QR and the guard verifies and confirms it. CampusPass marks her **On campus** and stops reminders, so none of the alerts in the table fire for this trip. A late return would still be accepted and recorded with the delay.

<details>
<summary>View the 6:05 PM exit and 6:52 PM entry in movement history</summary>

![Movement history with matching exit and entry records for the same outpass](docs/screenshots/movements.png)

</details>

**10. Review the records.** The student can look up past trips in **Movements**. The warden can use **Analytics** to compare approvals with gate traffic and **Audit history** to review individual actions. In this example, one approval led to one exit and one return.

<details>
<summary>View the warden’s approval and gate traffic report</summary>

![Warden analytics showing one approval, one exit, one entry and no overdue students](docs/screenshots/analytics.png)

</details>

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
