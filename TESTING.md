# SAATH — Test Report (`TESTING.md`)

> **Transparency Note:** Browser E2E tests were executed in automated headless Google Chrome using Playwright's simulated Geolocation API against the Firebase Local Emulator Suite (Hosting, Auth, Firestore). Real-device physical GPS satellite acquisition and cellular network handoffs must be verified manually on Android/iOS hardware after deploying to Firebase Hosting HTTPS.

## 1. How to Run All Automated Tests Locally

```bash
# 1. Install dev-only test tooling
npm install

# 2. Run Firestore Security Rules unit tests (requires Java 17+)
npm run test:rules

# 3. Run full end-to-end Playwright browser tests against Firebase Emulators
npm run test:e2e

# 4. Run responsive layout check across 320px, 360px, 768px, 1280px
node tests/verify-ui.mjs
```

---

## 2. Functional & E2E Test Results (`npm run test:e2e`)

| Test ID | Test Case | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **E2E-01** | Requester Anonymous Auth | Dashboard connects and displays secured/emulator badge | Connected via Firebase Auth Emulator | **PASS** |
| **E2E-02** | One-time link generation | Generates random `requestId` + `inviteToken` share URL | Generated `/share.html?r=...&t=...&m=one_time` | **PASS** |
| **E2E-03** | Copy link & WhatsApp share | Copies link to clipboard; builds `wa.me/?text=...` link | Clipboard matched URL; `wa.me` link verified | **PASS** |
| **E2E-04** | Elderly UI EN/HI toggle & Voice | Switches UI between English & Hindi; voice button executes cleanly | Heading/buttons translated; zero runtime errors | **PASS** |
| **E2E-05** | One-time location sharing (Android 360px) | Captures simulated GPS (`28.6315, 77.2167`) and shows success message | Displayed exact required confirmation message | **PASS** |
| **E2E-06** | Requester receives telemetry & distance | Updates status, distance, accuracy, and Google Maps directions URL | Status `"Location received"`, Distance `423 m`, Directions link valid | **PASS** |
| **E2E-07** | Replay claimed invite link | Second device attempting to reuse link is rejected | Redirected to `expired.html?reason=invalid` | **PASS** |
| **E2E-08** | Live sharing activation | Shows live consent banner, active badge, and `STOP SHARING` button | Live mode activated with prominent stop button | **PASS** |
| **E2E-09** | Live movement streaming | Moving recipient coordinates stream to requester dashboard | Updated to `28.61600` in real time | **PASS** |
| **E2E-10** | Requester Stop Sharing | Halts recipient session and updates both screens | Recipient redirected to `expired.html?reason=stopped` | **PASS** |
| **E2E-11** | Geolocation permission denied | Displays clear instructions to enable browser location permission | Exact permission-required message displayed | **PASS** |
| **E2E-12** | Network disconnection | Displays offline warning banner when offline | Offline banner activated immediately | **PASS** |
| **E2E-13** | Invalid & expired links | Redirects malformed or expired links away from share form | Redirected to `expired.html?reason=invalid` / `expired` | **PASS** |
| **E2E-14** | Dedicated `tracking.html` view | Renders status pill, metrics, and Leaflet map | Status `"Sharing stopped"` and telemetry rendered | **PASS** |

---

## 3. Security Rules Test Results (`npm run test:rules`)

| Test Case | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- |
| Valid request creation by authenticated requester | Allowed | Allowed | **PASS** |
| Unauthenticated read, list, and create | Denied | `PERMISSION_DENIED` | **PASS** |
| Stranger reading or listing another user's session | Denied (`get` & `list`) | `PERMISSION_DENIED` | **PASS** |
| Wrong invite token claim & post-claim replay attack | Denied | `PERMISSION_DENIED` | **PASS** |
| Out-of-bounds coordinates (`lat = 120`) & stranger location read | Denied | `PERMISSION_DENIED` | **PASS** |
| Claiming an expired session (`request.time >= expiresAt`) | Denied | `PERMISSION_DENIED` | **PASS** |
| Writing coordinates after requester stops session | Denied; requester `deleteDoc` allowed | Denied / Delete succeeded | **PASS** |

---

## 4. Responsive Viewport Results (`node tests/verify-ui.mjs`)

- Checked all 5 pages (`index.html`, `dashboard.html`, `share.html`, `tracking.html`, `expired.html`) at `320x640`, `360x800`, `768x1024`, and `1280x800`.
- **Result:** 20 / 20 combinations passed with **0 horizontal overflows**.
- Elderly primary button (`#shareLocationBtn`) measured `108.3 px` height on `320px` small Android and `82 px` on `360px` Android.

---

## 5. Bugs Caught & Fixed During Testing

1. **Landing page 12px horizontal overflow on 320px/360px mobile:** Fixed Bootstrap `.row.g-5` negative margin overflow by using `g-4 g-lg-5` and `overflow-x: clip` on `.hero-section`.
2. **Dashboard optimistic `onSnapshot` race condition:** `setDoc` triggered local `onSnapshot` before `sessionStorage` stored the newly generated share URL; fixed by storing the URL and assigning `activeRequestId` prior to `setDoc`.
3. **Firestore Rules `resource == null` evaluation warning:** Added explicit `resource != null` guard on `locationRequests` `allow update` rule.
4. **Java 17 compatibility with Firebase CLI:** Pinned `firebase-tools@13.35.1` in `package.json` test scripts because `firebase-tools@15+` requires JDK 21+.

---

## 6. Known Limitations
- **Real mobile hardware & Web Speech voices:** Voice synthesis availability and Hindi pronunciation quality depend on each phone's installed OS TTS engine.
- **Background live tracking:** Browsers pause `watchPosition()` if the user closes the browser or locks the screen on iOS/Android; keeping `share.html` open on screen is required for continuous updates.
- **GPS hardware unavailable (`POSITION_UNAVAILABLE`):** Error handling is implemented in `assets/js/location.js` and `assets/js/share.js`, while real indoor GPS signal loss should be field-tested on physical phones.
