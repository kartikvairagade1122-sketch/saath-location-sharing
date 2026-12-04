# SAATH — Simple Location Sharing

**Tagline:** *Together, even when apart.*

An accessibility-first, zero-budget (`₹0`) family location-sharing web application built so elderly family members can share their exact location with **one large button**—no app install, no registration, and no confusing map menus.

---

## Problem Statement
When elderly family members get separated in crowded markets, railway stations, malls, or festivals, operating Google Maps or explaining landmarks over a noisy phone call is stressful and error-prone. SAATH reduces the recipient's entire workflow to opening a WhatsApp/SMS link and tapping one giant button after explicit browser permission.

---

## Key Features
- **Zero-Friction Elderly Screen (`share.html`):** High-contrast UI, extra-large typography, giant touch targets (`82px–108px`), minimal clutter, and zero navigation distractions.
- **English & Hindi Voice Assistance:** Optional Web Speech API (`speechSynthesis`) guidance in English and Hindi, with automatic text fallback if unsupported.
- **One-Time & Live Modes:**
  - *One-Time:* Captures and shares a single location snapshot, then completes.
  - *Live Sharing (15 / 30 / 60 mins):* Uses `navigator.geolocation.watchPosition()` with smart write throttling, Screen Wake Lock support, offline buffering, and a prominent **STOP SHARING** button.
- **Requester Dashboard (`dashboard.html`) & Fullscreen Tracking (`tracking.html`):**
  - Generate cryptographically random request links.
  - Copy link, share via WhatsApp, or launch the device's native share menu.
  - Interactive Leaflet + OpenStreetMap view with custom markers, GPS accuracy circle, requester-to-recipient connecting line, approximate Haversine distance, live last-updated timestamp, and one-tap **Google Maps Directions**.
  - Automatic indoor Wi-Fi/cell fallback if high-accuracy GPS times out.
- **Zero-Budget & Privacy-First:** Runs 100% on Firebase Spark (Free) tier, Anonymous Auth, Firestore Security Rules, and OpenStreetMap. Zero PII collected.

---

## Technologies Used
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES Modules), Bootstrap 5.3, Bootstrap Icons
- **Maps:** Leaflet.js 1.9.4 + OpenStreetMap tiles
- **Voice:** Browser Web Speech API (`window.speechSynthesis`)
- **Backend & Hosting (Free Spark Plan):** Firebase Anonymous Authentication, Cloud Firestore, Firestore Security Rules v2, Firebase Hosting
- **Testing:** `@firebase/rules-unit-testing`, Firebase Local Emulator Suite, Playwright (`playwright-core` + Chrome)

---

## System Architecture

```text
Requester (dashboard.html)                  Recipient (share.html)
──────────────────────────                  ──────────────────────
1. Anonymous Auth                           1. Opens ?r=<id>&t=<token>
2. Generates random requestId (128-bit)     2. Hears optional EN/HI voice guide
   + inviteToken (256-bit)                  3. Taps SHARE MY LOCATION
3. Stores SHA-256(inviteToken)              4. Grants browser Geolocation permission
   in locationRequests/{id}                 5. Claims session via SHA-256 rule check
4. Listens via onSnapshot()   <──────────   6. Writes coordinates to locations/{id}
   & renders Leaflet + OSM map
```

### Project Structure
```text
MAP/
├── index.html                  # Landing page
├── dashboard.html              # Requester dashboard
├── share.html                  # Elderly user 1-tap sharing page
├── tracking.html               # Fullscreen active tracking page
├── expired.html                # Expired / stopped / invalid / denied page
├── assets/
│   ├── css/
│   │   ├── style.css           # Core design system & elderly high-contrast UI
│   │   └── responsive.css      # 320px–1280px+ responsive rules
│   ├── js/
│   │   ├── firebase-config.js  # Firebase web config
│   │   ├── firebase-init.js    # Firebase App/Auth/Firestore + Emulator auto-connect
│   │   ├── auth.js             # Anonymous Auth helper
│   │   ├── utils.js            # Crypto IDs, SHA-256, Haversine distance, formatters
│   │   ├── voice.js            # EN/HI Web Speech API wrapper
│   │   ├── location.js         # Geolocation + indoor timeout fallback + Wake Lock
│   │   ├── map.js              # Leaflet + OSM markers, accuracy circle, tile fallback
│   │   ├── session-service.js  # Shared Firestore session listener, stop & delete
│   │   ├── dashboard.js        # Requester dashboard controller
│   │   ├── share.js            # Elderly recipient controller
│   │   └── tracking.js         # Dedicated tracking page controller
│   └── images/
│       └── logo.svg            # SAATH vector logo
├── tests/
│   ├── firestore.rules.test.mjs
│   ├── e2e.spec.mjs
│   ├── verify-ui.mjs
│   └── test-plan.md
├── firebase.json
├── firestore.rules
├── firestore.indexes.json
├── .env.example
├── .gitignore
├── package.json
├── SECURITY.md
├── TESTING.md
└── DEPLOYMENT.md
```

---

## Local Testing & Development

### Prerequisites
- Node.js 20+ (tested on Node v26)
- OpenJDK 17+ (for Firebase Local Emulators using `firebase-tools@13.35.1`)
- Google Chrome (for Playwright E2E tests)

### Setup & Run Tests
```bash
npm install

# Run automated Firestore Security Rules tests
npm run test:rules

# Run automated end-to-end Playwright browser tests (Desktop + Android viewports)
npm run test:e2e

# Verify responsive layouts across 320px, 360px, 768px, 1280px
node tests/verify-ui.mjs
```

To try the app interactively in your browser using Local Emulators (without a live Firebase project):
```bash
npx --yes firebase-tools@13.35.1 emulators:start --project demo-saath-local --only auth,firestore,hosting
```
Then open `http://127.0.0.1:5000/dashboard.html?emulator=1`.

---

## Firebase Setup & Deployment
See [DEPLOYMENT.md](./DEPLOYMENT.md) for exact step-by-step instructions to deploy for **₹0** on the **Firebase Spark Plan**.

---

## Security Considerations
See [SECURITY.md](./SECURITY.md) for the complete threat model, Firestore Security Rules SHA-256 invite-token verification, and Spark-plan limitations.

---

## Limitations & Future Improvements
- **Browser Background Limitation:** Standard mobile web pages cannot guarantee continuous GPS updates if the user closes the browser or locks the screen; keeping `share.html` open on screen is required for Live Sharing.
- **No Automated Server TTL Without Blaze Plan:** Expired sessions are blocked by Firestore Security Rules and can be deleted manually from the dashboard.
- **Future Improvements:** Progressive Web App (PWA) installability, offline SMS fallback deep-links, and regional Indian language support (Marathi, Tamil, Bengali, Gujarati).
