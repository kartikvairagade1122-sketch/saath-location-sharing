/**
 * SAATH — Dedicated Active Location Tracking Page Controller (tracking.html)
 */

import { auth, db, isAppReady } from "./firebase-init.js";
import { ensureAnonymousAuth } from "./auth.js";
import { createSaathMap } from "./map.js";
import { getCurrentPositionWithFallback } from "./location.js";
import { subscribeToSession, stopSessionRequest } from "./session-service.js";
import {
  haversineDistanceMeters,
  formatDistance,
  formatRelativeTime,
  getEffectiveStatus,
  getStatusDisplay,
  buildGoogleMapsDirectionsUrl
} from "./utils.js";

const params = new URLSearchParams(window.location.search);
const requestId = params.get("r") || "";

const els = {
  statusPill: document.getElementById("trackingStatusPill"),
  errorAlert: document.getElementById("trackingErrorAlert"),
  trackMode: document.getElementById("trackMode"),
  trackDistance: document.getElementById("trackDistance"),
  trackAccuracy: document.getElementById("trackAccuracy"),
  trackUpdated: document.getElementById("trackUpdated"),
  trackMyLocationBtn: document.getElementById("trackMyLocationBtn"),
  trackGoogleMapsBtn: document.getElementById("trackGoogleMapsBtn"),
  trackStopBtn: document.getElementById("trackStopBtn"),
  trackRecenterBtn: document.getElementById("trackRecenterBtn"),
  trackFitBothBtn: document.getElementById("trackFitBothBtn")
};

let reqData = null;
let locData = null;
let myCoords = null;

const mapCtrl = createSaathMap({
  containerId: "trackingMap",
  tileFallbackId: "trackTileFallback",
  fallbackCoordsId: "trackFallbackCoords",
  fallbackOsmLinkId: "trackFallbackOsm"
});

function showError(msg) {
  els.errorAlert.textContent = msg;
  els.errorAlert.classList.remove("d-none");
}

function renderTracking() {
  if (!reqData) return;
  const status = getEffectiveStatus(reqData);
  const display = getStatusDisplay(status);
  els.statusPill.className = `status-pill ${display.pillClass}`;
  els.statusPill.innerHTML = display.isLive
    ? `<span class="live-dot"></span> ${display.label}`
    : display.label;

  els.trackMode.textContent =
    reqData.sharingMode === "live"
      ? `Live (${reqData.durationMinutes}m)`
      : "One-Time";
  els.trackStopBtn.disabled = status === "stopped" || status === "expired";

  if (locData) {
    els.trackAccuracy.textContent =
      typeof locData.accuracy === "number" ? `±${Math.round(locData.accuracy)} m` : "--";
    els.trackUpdated.textContent = formatRelativeTime(locData.updatedAt);

    if (myCoords) {
      const dist = haversineDistanceMeters(
        myCoords.lat,
        myCoords.lng,
        locData.latitude,
        locData.longitude
      );
      els.trackDistance.textContent = formatDistance(dist);
      els.trackFitBothBtn.classList.remove("d-none");
    } else {
      els.trackDistance.textContent = "Enable My Loc";
    }

    els.trackGoogleMapsBtn.href = buildGoogleMapsDirectionsUrl(
      locData.latitude,
      locData.longitude
    );
    els.trackGoogleMapsBtn.classList.remove("disabled");
    els.trackGoogleMapsBtn.removeAttribute("aria-disabled");
  }
}

async function initTracking() {
  if (!requestId) {
    showError("Missing request ID. Please select a session from your Dashboard.");
    els.trackStopBtn.disabled = true;
    return;
  }
  if (!isAppReady) {
    showError("Firebase is not configured yet.");
    els.trackStopBtn.disabled = true;
    return;
  }

  try {
    await ensureAnonymousAuth(auth);
    subscribeToSession(db, requestId, {
      onRequest(data) {
        if (!data) {
          showError("Request not found or you do not have permission to view it.");
          return;
        }
        reqData = data;
        renderTracking();
      },
      onLocation(data) {
        locData = data;
        if (data) {
          mapCtrl.setRecipientLocation(
            data.latitude,
            data.longitude,
            data.accuracy,
            `Family Member (±${Math.round(data.accuracy || 0)} m)`
          );
        }
        renderTracking();
      },
      onError(err) {
        showError(`Access error: ${err.message}`);
      }
    });
  } catch (err) {
    showError(`Authentication error: ${err.message}`);
  }
}

els.trackMyLocationBtn.addEventListener("click", async () => {
  els.trackMyLocationBtn.disabled = true;
  try {
    const pos = await getCurrentPositionWithFallback();
    myCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    mapCtrl.setRequesterLocation(myCoords.lat, myCoords.lng);
    renderTracking();
    if (locData) mapCtrl.fitBothLocations();
  } catch {
    showError("Could not access your current location. You can still view your family member's pin.");
  } finally {
    els.trackMyLocationBtn.disabled = false;
  }
});

els.trackStopBtn.addEventListener("click", async () => {
  if (!db || !requestId) return;
  await stopSessionRequest(db, requestId);
});

els.trackRecenterBtn.addEventListener("click", () => mapCtrl.recenterOnRecipient());
els.trackFitBothBtn.addEventListener("click", () => mapCtrl.fitBothLocations());

setInterval(renderTracking, 5000);
initTracking();
