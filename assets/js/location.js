/**
 * SAATH — Geolocation, Indoor Fallback & Screen Wake Lock Helpers
 */

function normalizeGeolocationError(err) {
  if (!err) return "GPS_UNAVAILABLE";
  if (err.code === 1) return "PERMISSION_DENIED";
  if (err.code === 2) return "GPS_UNAVAILABLE";
  if (err.code === 3) return "TIMEOUT";
  return "GPS_UNAVAILABLE";
}

function getPosPromise(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

/**
 * Requests the current position with high accuracy first.
 * If high-accuracy GPS times out indoors, falls back once to network/Wi-Fi accuracy.
 */
export async function getCurrentPositionWithFallback() {
  if (!("geolocation" in navigator)) {
    const error = new Error("Geolocation not supported");
    error.saathCode = "GPS_UNAVAILABLE";
    throw error;
  }

  try {
    return await getPosPromise({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    });
  } catch (err) {
    // Only retry with lower accuracy if GPS timed out (not if user denied permission)
    if (err && err.code === 3) {
      try {
        return await getPosPromise({
          enableHighAccuracy: false,
          timeout: 10000,
          maximumAge: 30000
        });
      } catch (fallbackErr) {
        const wrapped = new Error(fallbackErr.message || "Location unavailable");
        wrapped.saathCode = normalizeGeolocationError(fallbackErr);
        throw wrapped;
      }
    }
    const wrapped = new Error(err.message || "Location unavailable");
    wrapped.saathCode = normalizeGeolocationError(err);
    throw wrapped;
  }
}

/**
 * Starts continuous position watching while the browser tab stays open.
 */
export function startLiveWatch({ onPosition, onError }) {
  if (!("geolocation" in navigator)) {
    onError("GPS_UNAVAILABLE");
    return { stop() {} };
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => onPosition(pos),
    (err) => onError(normalizeGeolocationError(err)),
    {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 5000
    }
  );

  return {
    stop() {
      navigator.geolocation.clearWatch(watchId);
    }
  };
}

/**
 * Attempts to keep the phone screen awake during active live sharing.
 */
export async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator && typeof navigator.wakeLock.request === "function") {
      return await navigator.wakeLock.request("screen");
    }
  } catch {
    // Ignore unsupported or battery-saver restrictions gracefully
  }
  return null;
}

export async function releaseWakeLock(sentinel) {
  try {
    if (sentinel && typeof sentinel.release === "function" && !sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // Ignore
  }
}
