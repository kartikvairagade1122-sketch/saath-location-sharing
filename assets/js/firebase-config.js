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
  apiKey: "REPLACE_WITH_YOUR_FIREBASE_API_KEY",
  authDomain: "REPLACE_WITH_YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "REPLACE_WITH_YOUR_PROJECT_ID",
  storageBucket: "REPLACE_WITH_YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "REPLACE_WITH_YOUR_SENDER_ID",
  appId: "REPLACE_WITH_YOUR_APP_ID"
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
