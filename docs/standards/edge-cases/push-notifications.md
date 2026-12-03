---
topic: Sending push notifications (FCM, web push, scheduled reminders, delivery metrics)
prefix: PUSH
applies-when: push notification, FCM, Firebase messaging, web push, service worker notification, reminder scheduler, announcement send, delivery metrics, quiet hours
---

### PUSH-01 "Accepted by the push service" is reported as delivered
- Applies when: code counts, stores, labels or reports the outcome of a push send.
- Edge case: the push service's success means it took the message, not that a device showed it, so a report promises more than is known.
- Required behaviour: counts, field names shown to people and labels say "accepted"; delivery is claimed only from a source that reports it.
- Verify: a test of the metric fields and their meaning, and a screenshot of any page that shows them with the word "accepted".
- Origin: 2026-11-28_discord-calendar-and-game-status-alerts

### PUSH-02 A restart or re-poll sends the same notification twice
- Applies when: a notification is produced by a scheduler, a poll, a replayed event or a retried request.
- Edge case: the process restarts between sending and recording, or the same event is seen again, and people are notified twice.
- Required behaviour: each send has a stored key derived from what it is about, recorded before sending; a key already present sends nothing.
- Verify: a test that restarts the sender between two ticks, and repeats the same request, and counts one send.
- Origin: 2026-11-28_discord-calendar-and-game-status-alerts

### PUSH-03 A local-time window is computed with a fixed offset
- Applies when: behaviour depends on the hour of day where a person or a service is (quiet hours, "8am", an all-day entry).
- Edge case: a stored UTC offset is right for half the year; daylight saving, a half-hour zone or a different zone for the data and the reader
  shifts messages into the night.
- Required behaviour: store the IANA timezone name and compute each moment with it; the data's timezone and the reader's are never assumed equal.
- Verify: tests on both daylight saving transition days, with a half-hour zone and with a zone on the other side of the date line.
- Origin: 2026-11-28_discord-calendar-and-game-status-alerts
