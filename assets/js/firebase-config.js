/**
 * SAATH — Firebase Client Configuration
 *
 * IMPORTANT:
 * Replace the placeholder values below with your Firebase Spark project's
 * Web App configuration from:
 * Firebase Console -> Project Settings -> General -> Your apps -> Web app.
 *
 * Do NOT place service account private keys here.
 * Security is enforced by firestore.rules + Firebase Anonymous Auth.
 */

export const firebaseConfig = {
  apiKey: "AIzaSyDQu7vZRfToP9eiVP99pV3pRFRaKMh9_kw",
  authDomain: "saath-location-sharing.firebaseapp.com",
  projectId: "saath-location-sharing",
  storageBucket: "saath-location-sharing.firebasestorage.app",
  messagingSenderId: "262838748535",
  appId: "1:262838748535:web:a02321e6656447050b8d72"
};

/**
 * Checks whether the Firebase web config still uses placeholder strings.
 */
export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.startsWith("REPLACE_") &&
    !firebaseConfig.projectId.startsWith("REPLACE_")
  );
}
