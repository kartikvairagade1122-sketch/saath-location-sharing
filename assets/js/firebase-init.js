/**
 * SAATH — Firebase Initialization
 * Supports production Firebase Hosting and automatic Local Emulator mode
 * when running on localhost/127.0.0.1 with ?emulator=1 or unconfigured keys.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  connectAuthEmulator
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  connectFirestoreEmulator
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

const params = new URLSearchParams(window.location.search);
const isLocalhost =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";

const useEmulator =
  isLocalhost &&
  (params.get("emulator") === "1" ||
    window.localStorage.getItem("saath_use_emulator") === "1");

// When using local emulators before production Firebase keys exist,
// Firebase SDK accepts a deterministic demo projectId and dummy apiKey.
const effectiveConfig = useEmulator && !isFirebaseConfigured()
  ? {
      apiKey: "demo-saath-local-emulator-key",
      authDomain: "demo-saath-local.firebaseapp.com",
      projectId: "demo-saath-local",
      appId: "1:000000000000:web:saathdemo"
    }
  : firebaseConfig;

export const isAppReady = isFirebaseConfigured() || useEmulator;
export const isUsingEmulator = useEmulator;

let app = null;
let auth = null;
let db = null;

if (isAppReady) {
  app = initializeApp(effectiveConfig);
  auth = getAuth(app);
  db = getFirestore(app);

  if (useEmulator) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
}

export { app, auth, db };
