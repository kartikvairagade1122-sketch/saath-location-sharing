# SAATH — Security & Privacy Architecture (`SECURITY.md`)

## 1. Privacy-First Data Minimization
SAATH stores only the minimum ephemeral data required to connect two consenting users:
- **Zero PII:** No names, phone numbers, email addresses, contacts, or account passwords are collected.
- **No Location History:** Only a single `locations/{requestId}` document stores the latest coordinates; previous coordinates are overwritten rather than logged as a trail.
- **User Consent Required:** Browser Geolocation API is invoked **only** when the recipient explicitly taps **SHARE MY LOCATION** and taps **Allow** in their browser's permission prompt.

## 2. Cryptographic Session & Token Design (Zero-Budget Spark Plan)
Cloud Functions for Firebase require the paid Blaze billing plan. Rather than trusting insecure client-side token checks or leaving Firestore open to public reads, SAATH implements **Zero-Trust Cryptographic Claiming** directly in `firestore.rules`:

1. **Random Identifiers:**
   - `requestId`: 128-bit cryptographically random URL-safe ID (`crypto.getRandomValues`).
   - `inviteToken`: Separate 256-bit cryptographically random secret included in the share link (`?t=...`), never stored in plaintext in Firestore during creation.
   - `inviteTokenHash`: Lowercase SHA-256 hex digest stored on `locationRequests/{requestId}`.
2. **No Public Reads or Listing:**
   - `allow list` on `locationRequests` is restricted strictly to `resource.data.requesterUid == request.auth.uid`.
   - `allow list` on `locations` is always `false`.
   - `allow get` on both collections requires `request.auth.uid` to match either `requesterUid` or the claimed `recipientUid`.
3. **Server-Enforced SHA-256 Token Verification:**
   - A recipient claims a `waiting`, non-expired request via `updateDoc` submitting `claimedToken`.
   - Firestore Security Rules compute `hashing.sha256(request.resource.data.claimedToken.toUtf8()).toHexString().lower()` server-side and allow claiming **only** if it equals `resource.data.inviteTokenHash` and `resource.data.recipientUid == null`.
   - Once claimed, `recipientUid` is locked to that single Firebase Anonymous Auth UID, preventing replay attacks by any third party even if the link is forwarded later.
4. **Expiry & Kill Switch:**
   - Firestore Rules reject new claims and coordinate writes whenever `request.time >= expiresAt` or `status == 'stopped'`.
   - Both the requester and recipient can set `status = 'stopped'` immediately.
   - Requesters can permanently delete `locations/{requestId}` and `locationRequests/{requestId}` from the dashboard.

## 3. Transport & Header Hardening (`firebase.json`)
- `Referrer-Policy: origin` sends only the origin (`https://<domain>/`) without path or `?r=...&t=...` query parameters, keeping invite tokens private while satisfying OpenStreetMap's tile usage Referer policy.
- `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY` mitigate MIME sniffing and clickjacking.
- Deployed exclusively over Firebase Hosting HTTPS (required by browsers for the Geolocation API).

## 4. Honest Spark-Plan Limitations
- **No Scheduled Server Cleanup:** Without Cloud Functions (Blaze plan) or Firestore TTL configuration, expired documents remain in Firestore until deleted by the requester from the dashboard, though Firestore Security Rules block all unauthorized reads and all expired writes/claims.
- **URL Token Visibility in Messaging Apps:** Because WhatsApp/SMS share a clickable URL, anyone the recipient manually forwards the *unused* link to before claiming could claim it first; once claimed, nobody else can claim it.
