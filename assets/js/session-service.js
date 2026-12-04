/**
 * SAATH — Shared Firestore Session & Telemetry Service
 * Used by both dashboard.js and tracking.js to avoid duplicate subscription logic.
 */

import {
  doc,
  onSnapshot,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/**
 * Subscribes to both locationRequests/{requestId} and locations/{requestId}.
 * Returns a combined unsubscribe function.
 */
export function subscribeToSession(db, requestId, { onRequest, onLocation, onError }) {
  const reqRef = doc(db, "locationRequests", requestId);
  const locRef = doc(db, "locations", requestId);

  const unsubReq = onSnapshot(
    reqRef,
    (snap) => {
      onRequest(snap.exists() ? snap.data() : null);
    },
    (err) => {
      if (onError) onError(err);
    }
  );

  const unsubLoc = onSnapshot(
    locRef,
    (snap) => {
      onLocation(snap.exists() ? snap.data() : null);
    },
    (err) => {
      if (onError) onError(err);
    }
  );

  return () => {
    unsubReq();
    unsubLoc();
  };
}

/**
 * Stops an active location sharing session from the requester side.
 */
export async function stopSessionRequest(db, requestId) {
  const reqRef = doc(db, "locationRequests", requestId);
  await updateDoc(reqRef, {
    status: "stopped",
    lastUpdatedAt: serverTimestamp()
  });
}

/**
 * Permanently deletes stored location coordinates and request metadata.
 */
export async function deleteSessionData(db, requestId) {
  const locRef = doc(db, "locations", requestId);
  const reqRef = doc(db, "locationRequests", requestId);
  try {
    await deleteDoc(locRef);
  } catch {
    // Location doc may not exist if recipient never shared
  }
  await deleteDoc(reqRef);
}
