/**
 * SAATH — Firebase Anonymous Authentication Helper
 */

import {
  signInAnonymously,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

let pendingSignIn = null;

/**
 * Signs in anonymously if no user session exists and deduplicates concurrent calls.
 * @param {import("firebase/auth").Auth} auth
 */
export async function ensureAnonymousAuth(auth) {
  if (!auth) {
    throw new Error("Firebase Auth is not initialized.");
  }
  if (auth.currentUser) {
    return auth.currentUser;
  }
  if (!pendingSignIn) {
    pendingSignIn = new Promise((resolve, reject) => {
      const unsubscribe = onAuthStateChanged(
        auth,
        async (user) => {
          if (user) {
            unsubscribe();
            resolve(user);
            return;
          }
          try {
            const cred = await signInAnonymously(auth);
            unsubscribe();
            resolve(cred.user);
          } catch (err) {
            unsubscribe();
            reject(err);
          }
        },
        (err) => {
          unsubscribe();
          reject(err);
        }
      );
    }).finally(() => {
      pendingSignIn = null;
    });
  }
  return pendingSignIn;
}
