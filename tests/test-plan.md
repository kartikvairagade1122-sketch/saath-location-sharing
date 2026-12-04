# SAATH — Test Plan

## 1. Automated Security Rules Tests (`tests/firestore.rules.test.mjs`)
- **SEC-01:** Authenticated user can create valid `locationRequests/{requestId}` for themselves.
- **SEC-02:** Unauthenticated clients cannot read, list, create, or update any document.
- **SEC-03:** Authenticated strangers cannot `get` or `list` another user's `locationRequests`.
- **SEC-04:** Wrong `claimedToken` fails SHA-256 verification; valid `claimedToken` claims once; replay by a second UID fails.
- **SEC-05:** Only claimed `recipientUid` can write valid bounded coordinates (`[-90,90]`, `[-180,180]`); strangers cannot read or write `locations`.
- **SEC-06:** Expired sessions reject claims and location writes.
- **SEC-07:** Stopping a session (`status: 'stopped'`) blocks subsequent location writes and allows requester cleanup (`deleteDoc`).

## 2. Automated Browser E2E Tests (`tests/e2e.spec.mjs`)
- **E2E-01 to E2E-03:** Dashboard Anonymous Auth, One-Time request link generation, Clipboard copy, WhatsApp URL format.
- **E2E-04 to E2E-06:** Android mobile viewport (`360x800`), English/Hindi toggle, Voice button trigger, Simulated GPS share (`28.6315, 77.2167`), Requester map telemetry, Haversine distance, Google Maps directions link.
- **E2E-07:** Replay of claimed invite link blocked (`expired.html?reason=invalid`).
- **E2E-08 to E2E-10:** Live sharing mode, `watchPosition` movement update, Requester Stop Sharing halting recipient session.
- **E2E-11 to E2E-13:** Permission denied prompt guidance, offline banner detection, invalid/expired URL redirects.
- **E2E-14:** Dedicated `tracking.html` view renders telemetry cleanly.

## 3. Responsive Viewport Verification (`tests/verify-ui.mjs`)
- All 5 pages checked at `320x640`, `360x800`, `768x1024`, and `1280x800` for zero horizontal overflow and accessible button sizing.
