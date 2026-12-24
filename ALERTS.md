# CampusPass return alerts

The form uses Indian Standard Time. Evening trips default to 18:00–22:30 for all eight hostels. Both fields are editable. Choose the final return date for a multi-day home visit. The approved timestamp determines the deadline.

For a student who exits before 19:00 with a 20:00 deadline, the inbox receives reminders at 19:00, 19:30 and 19:45. At 20:00 the student and assigned hostel wardens receive an overdue alert if the student is still outside. No reminders are sent before exit or after return. Missed reminders do not accumulate. A late entry closes the trip and records minutes late. Gate totals use the IST calendar day.

## Delivery

- The server checks every 30 seconds and when it starts. MongoDB records each reminder stage atomically with the pending event. The inbox persists across reconnects. Push and email are best effort.
- After deploying, the designated cloud student can open the notification bell and **Alert settings** to enable return emails. This uses the existing restricted Brevo API. The preference defaults to off. It never enables email for other accounts.
- For optional Web Push, generate one VAPID pair from the server folder with `npx --no-install web-push generate-vapid-keys` in a private terminal. Store VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (a mailto contact or HTTPS URL) in the hosting service's environment. Keep the private key out of source control. Redeploy, then enable device alerts in the same settings. On iPhone, use Safari's Add to Home Screen and open the app from the Home Screen. Use a personal device. Signing out removes this device's subscription. Re-enable after 90 days.
- Test with fictional data. The automated suite simulates elapsed time, Web Push and Brevo. Verify delivery separately on a real device.

## Optional external checks

A sleeping server cannot run its timer. For the included GitHub Actions fallback, generate an independent random 32-byte secret and set the same DEADLINE_JOB_KEY in Render and GitHub Actions secrets. Redeploy Render first. Then set the GitHub Actions repository variable ENABLE_DEADLINE_CHECKS to true. Use the manual workflow once and check the result. Never paste the secret into GitHub source or workflow logs.

The workflow is disabled by default and targets this project's Render URL. It polls every five minutes when enabled. Schedules can be delayed and frequent invocations consume hosting resources. For time-critical use, choose an always-running service with monitoring. Do not rely on these alerts for emergency response.
