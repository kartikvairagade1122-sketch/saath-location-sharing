/**
 * SAATH — Shared Utilities
 * Cryptographic IDs, SHA-256 hashing, Haversine distance, time formatting, and escaping.
 */

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/**
 * Generates a cryptographically secure URL-safe random string.
 * @param {number} byteLength
 * @returns {string}
 */
export function generateSecureId(byteLength = 16) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let result = "";
  for (let i = 0; i < bytes.length; i += 1) {
    result += BASE64URL_ALPHABET[bytes[i] & 63];
  }
  return result;
}

/**
 * Computes lowercase SHA-256 hex digest using Web Crypto API.
 * @param {string} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Computes great-circle distance in metres between two coordinates.
 */
export function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Formats distance cleanly for humans (e.g., "340 m" or "1.8 km").
 */
export function formatDistance(meters) {
  if (typeof meters !== "number" || Number.isNaN(meters)) return "--";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

/**
 * Converts a Firestore Timestamp, Date, or epoch ms into epoch ms.
 */
export function toMillis(value) {
  if (!value) return null;
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  return null;
}

/**
 * Formats a timestamp into short relative text ("Just now", "18s ago", "4m ago").
 */
export function formatRelativeTime(value) {
  const ms = toMillis(value);
  if (!ms) return "--";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

/**
 * Formats remaining time until expiry.
 */
export function formatTimeRemaining(expiresAt) {
  const ms = toMillis(expiresAt);
  if (!ms) return "--";
  const diffMs = ms - Date.now();
  if (diffMs <= 0) return "Expired";
  const mins = Math.ceil(diffMs / 60000);
  if (mins <= 1) return "Less than 1 min left";
  return `${mins} mins left`;
}

/**
 * Determines effective request status taking expiration into account.
 */
export function getEffectiveStatus(reqData) {
  if (!reqData) return "waiting";
  if (reqData.status === "stopped") return "stopped";
  const expMs = toMillis(reqData.expiresAt);
  if (expMs && Date.now() >= expMs) {
    return "expired";
  }
  return reqData.status || "waiting";
}

/**
 * Returns human-friendly label & CSS class for a request status.
 */
export function getStatusDisplay(status) {
  switch (status) {
    case "waiting":
      return { label: "Waiting for response", pillClass: "status-waiting" };
    case "accepted":
    case "completed":
      return { label: "Location received", pillClass: "status-received" };
    case "live":
      return { label: "Live sharing active", pillClass: "status-live", isLive: true };
    case "stopped":
      return { label: "Sharing stopped", pillClass: "status-stopped" };
    case "expired":
      return { label: "Request expired", pillClass: "status-expired" };
    default:
      return { label: "Waiting for response", pillClass: "status-waiting" };
  }
}

export function buildGoogleMapsDirectionsUrl(lat, lng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${lat},${lng}`
  )}`;
}

export function buildOpenStreetMapUrl(lat, lng) {
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(
    lat
  )}&mlon=${encodeURIComponent(lng)}#map=17/${encodeURIComponent(
    lat
  )}/${encodeURIComponent(lng)}`;
}

export function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
