/**
 * SAATH — Requester Dashboard Controller
 */

import {
  doc,
  setDoc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  Timestamp,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, isAppReady, isUsingEmulator } from "./firebase-init.js";
import { ensureAnonymousAuth } from "./auth.js";
import { createSaathMap } from "./map.js";
import { getCurrentPositionWithFallback } from "./location.js";
import {
  subscribeToSession,
  stopSessionRequest,
  deleteSessionData
} from "./session-service.js";
import {
  generateSecureId,
  sha256Hex,
  haversineDistanceMeters,
  formatDistance,
  formatRelativeTime,
  formatTimeRemaining,
  getEffectiveStatus,
  getStatusDisplay,
  buildGoogleMapsDirectionsUrl,
  toMillis,
  escapeHtml
} from "./utils.js";

const els = {
  configBanner: document.getElementById("configWarningBanner"),
  authBadge: document.getElementById("authStatusBadge"),
  toastArea: document.getElementById("dashboardToastArea"),
  createForm: document.getElementById("createRequestForm"),
  createBtn: document.getElementById("createRequestBtn"),
  modeOneTime: document.getElementById("modeOneTime"),
  modeLive: document.getElementById("modeLive"),
  durationSelect: document.getElementById("durationSelect"),
  shareLinkCard: document.getElementById("shareLinkCard"),
  activeStatusPill: document.getElementById("activeStatusPill"),
  sessionExpiryMeta: document.getElementById("sessionExpiryMeta"),
  generatedLinkInput: document.getElementById("generatedLinkInput"),
  copyLinkBtn: document.getElementById("copyLinkBtn"),
  whatsappShareBtn: document.getElementById("whatsappShareBtn"),
  nativeShareBtn: document.getElementById("nativeShareBtn"),
  openTrackingPageBtn: document.getElementById("openTrackingPageBtn"),
  stopSharingBtn: document.getElementById("stopSharingBtn"),
  recentRequestsList: document.getElementById("recentRequestsList"),
  requestCountBadge: document.getElementById("requestCountBadge"),
  mapSubtitle: document.getElementById("mapSubtitle"),
  toggleMyLocationBtn: document.getElementById("toggleMyLocationBtn"),
  googleMapsDirBtn: document.getElementById("googleMapsDirBtn"),
  metricStatus: document.getElementById("metricStatus"),
  metricDistance: document.getElementById("metricDistance"),
  metricAccuracy: document.getElementById("metricAccuracy"),
  metricUpdated: document.getElementById("metricUpdated"),
  recenterRecipientBtn: document.getElementById("recenterRecipientBtn"),
  fitBothBtn: document.getElementById("fitBothBtn"),
  requesterGeoWarning: document.getElementById("requesterGeoWarning")
};

let currentUser = null;
let activeRequestId = null;
let activeRequestData = null;
let activeLocationData = null;
let requesterCoords = null;
let unsubscribeSelectedSession = null;

const saathMap = createSaathMap({
  containerId: "dashboardMap",
  tileFallbackId: "mapTileFallback",
  fallbackCoordsId: "fallbackCoordsText",
  fallbackOsmLinkId: "fallbackOsmLink"
});

function showNotice(message, type = "info") {
  const alertDiv = document.createElement("div");
  alertDiv.className = `alert alert-${type} alert-dismissible fade show py-2 small`;
  alertDiv.role = "alert";
  alertDiv.innerHTML = `<span>${escapeHtml(message)}</span>
    <button type="button" class="btn-close py-2" data-bs-dismiss="alert" aria-label="Close"></button>`;
  els.toastArea.innerHTML = "";
  els.toastArea.appendChild(alertDiv);
}

function buildShareUrl(requestId, inviteToken, sharingMode, expiresAtMs) {
  const url = new URL("./share.html", window.location.href);
  url.searchParams.set("r", requestId);
  url.searchParams.set("t", inviteToken);
  url.searchParams.set("m", sharingMode);
  url.searchParams.set("e", String(expiresAtMs));
  if (isUsingEmulator) {
    url.searchParams.set("emulator", "1");
  }
  return url.toString();
}

function buildTrackingUrl(requestId) {
  const url = new URL("./tracking.html", window.location.href);
  url.searchParams.set("r", requestId);
  if (isUsingEmulator) {
    url.searchParams.set("emulator", "1");
  }
  return url.toString();
}

function updateShareCardLinks(shareUrl) {
  els.generatedLinkInput.value = shareUrl;
  const whatsappText = encodeURIComponent(
    `Please tap this SAATH link and press "SHARE MY LOCATION" so I can find you safely:\n${shareUrl}`
  );
  els.whatsappShareBtn.href = `https://wa.me/?text=${whatsappText}`;

  if (typeof navigator.share === "function") {
    els.nativeShareBtn.classList.remove("d-none");
  } else {
    els.nativeShareBtn.classList.add("d-none");
  }
}

function renderStatusPill(pillEl, status) {
  const display = getStatusDisplay(status);
  pillEl.className = `status-pill ${display.pillClass}`;
  pillEl.innerHTML = display.isLive
    ? `<span class="live-dot"></span> ${escapeHtml(display.label)}`
    : escapeHtml(display.label);
}

function refreshTelemetryUI() {
  if (!activeRequestData) {
    els.metricStatus.textContent = "--";
    els.metricDistance.textContent = "--";
    els.metricAccuracy.textContent = "--";
    els.metricUpdated.textContent = "--";
    return;
  }

  const effectiveStatus = getEffectiveStatus(activeRequestData);
  renderStatusPill(els.activeStatusPill, effectiveStatus);
  els.metricStatus.textContent = getStatusDisplay(effectiveStatus).label;

  const expText = formatTimeRemaining(activeRequestData.expiresAt);
  const modeLabel =
    activeRequestData.sharingMode === "live"
      ? `Live (${activeRequestData.durationMinutes} min)`
      : "One-Time";
  els.sessionExpiryMeta.textContent = `${modeLabel} • ${expText}`;

  const canStop = effectiveStatus !== "stopped" && effectiveStatus !== "expired";
  els.stopSharingBtn.disabled = !canStop;

  if (activeLocationData) {
    const { latitude, longitude, accuracy, updatedAt } = activeLocationData;
    els.metricAccuracy.textContent =
      typeof accuracy === "number" ? `±${Math.round(accuracy)} m` : "--";
    els.metricUpdated.textContent = formatRelativeTime(updatedAt);

    if (requesterCoords) {
      const dist = haversineDistanceMeters(
        requesterCoords.lat,
        requesterCoords.lng,
        latitude,
        longitude
      );
      els.metricDistance.textContent = formatDistance(dist);
      els.fitBothBtn.classList.remove("d-none");
    } else {
      els.metricDistance.textContent = "Enable My Loc";
    }

    els.googleMapsDirBtn.href = buildGoogleMapsDirectionsUrl(latitude, longitude);
    els.googleMapsDirBtn.classList.remove("disabled");
    els.googleMapsDirBtn.removeAttribute("aria-disabled");
    els.mapSubtitle.textContent = `Coordinates: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  } else {
    els.metricAccuracy.textContent = "--";
    els.metricUpdated.textContent = "Waiting";
    els.metricDistance.textContent = "--";
    els.googleMapsDirBtn.href = "#";
    els.googleMapsDirBtn.classList.add("disabled");
    els.googleMapsDirBtn.setAttribute("aria-disabled", "true");
    els.mapSubtitle.textContent =
      effectiveStatus === "waiting"
        ? "Waiting for your family member to open the link and tap Share..."
        : "No location received for this request.";
  }
}

function selectRequest(requestId, cachedShareUrl = null) {
  if (!db || !requestId) return;
  activeRequestId = requestId;
  activeLocationData = null;
  saathMap.clearLocations();

  els.shareLinkCard.classList.remove("d-none");
  const shareCardTitle = document.getElementById("shareCardTitle");
  if (shareCardTitle) {
    shareCardTitle.textContent = `Share This Link (#${requestId.slice(0, 6)})`;
  }
  els.openTrackingPageBtn.href = buildTrackingUrl(requestId);

  const storedUrl =
    cachedShareUrl || window.sessionStorage.getItem(`saath_link_${requestId}`);
  if (storedUrl) {
    updateShareCardLinks(storedUrl);
    els.copyLinkBtn.disabled = false;
    els.whatsappShareBtn.classList.remove("disabled");
    els.whatsappShareBtn.removeAttribute("aria-disabled");
  } else {
    els.generatedLinkInput.value = "(Share link is only held in the tab that created it)";
    els.whatsappShareBtn.href = "#";
    els.whatsappShareBtn.classList.add("disabled");
    els.whatsappShareBtn.setAttribute("aria-disabled", "true");
    els.copyLinkBtn.disabled = true;
    els.nativeShareBtn.classList.add("d-none");
  }

  if (unsubscribeSelectedSession) {
    unsubscribeSelectedSession();
  }

  unsubscribeSelectedSession = subscribeToSession(db, requestId, {
    onRequest(reqData) {
      activeRequestData = reqData;
      refreshTelemetryUI();
    },
    onLocation(locData) {
      activeLocationData = locData;
      if (locData) {
        saathMap.setRecipientLocation(
          locData.latitude,
          locData.longitude,
          locData.accuracy,
          `Family Member (±${Math.round(locData.accuracy || 0)} m)`
        );
      }
      refreshTelemetryUI();
    },
    onError(err) {
      showNotice(`Session sync error: ${err.message}`, "danger");
    }
  });
}

function renderRecentRequests(docs) {
  els.requestCountBadge.textContent = String(docs.length);
  if (docs.length === 0) {
    els.recentRequestsList.innerHTML =
      '<p class="text-secondary small mb-0">No location requests created yet in this browser.</p>';
    return;
  }

  els.recentRequestsList.innerHTML = "";
  for (const data of docs) {
    const status = getEffectiveStatus(data);
    const display = getStatusDisplay(status);
    const createdText = data.createdAt ? formatRelativeTime(data.createdAt) : "Just now";
    const isSelected = data.requestId === activeRequestId;

    const item = document.createElement("div");
    item.className = `p-2 px-3 rounded-3 border d-flex align-items-center justify-content-between gap-2 ${
      isSelected ? "border-success bg-light" : "bg-white"
    }`;

    item.innerHTML = `
      <button type="button" class="btn btn-link text-start text-decoration-none p-0 flex-grow-1 select-req-btn">
        <div class="d-flex align-items-center flex-wrap gap-2">
          <span class="status-pill ${display.pillClass}" style="font-size:0.75rem; padding:0.2rem 0.6rem;">
            ${escapeHtml(display.label)}
          </span>
          <span class="badge text-bg-light border text-secondary font-monospace">#${escapeHtml(data.requestId.slice(0, 6))}</span>
          <span class="small text-secondary">${
            data.sharingMode === "live" ? "Live" : "One-Time"
          } &bull; ${escapeHtml(createdText)}</span>
        </div>
      </button>
      <button type="button" class="btn btn-sm btn-outline-secondary delete-req-btn" title="Delete session data" aria-label="Delete session data">
        <i class="bi bi-trash"></i>
      </button>
    `;

    item.querySelector(".select-req-btn").addEventListener("click", () => {
      selectRequest(data.requestId);
      renderRecentRequests(docs);
    });

    item.querySelector(".delete-req-btn").addEventListener("click", async () => {
      try {
        await deleteSessionData(db, data.requestId);
        window.sessionStorage.removeItem(`saath_link_${data.requestId}`);
        if (activeRequestId === data.requestId) {
          activeRequestId = null;
          activeRequestData = null;
          activeLocationData = null;
          saathMap.clearLocations();
          els.shareLinkCard.classList.add("d-none");
          refreshTelemetryUI();
        }
        showNotice("Session and stored coordinates deleted.", "secondary");
      } catch (err) {
        showNotice(`Could not delete session: ${err.message}`, "danger");
      }
    });

    els.recentRequestsList.appendChild(item);
  }
}

async function initDashboard() {
  if (!isAppReady) {
    els.configBanner.classList.remove("d-none");
    els.authBadge.innerHTML = '<i class="bi bi-exclamation-circle me-1"></i> Not Configured';
    els.createBtn.disabled = true;
    return;
  }

  try {
    currentUser = await ensureAnonymousAuth(auth);
    els.authBadge.className = "badge text-bg-success";
    els.authBadge.innerHTML = isUsingEmulator
      ? '<i class="bi bi-cpu me-1"></i> Emulator Ready'
      : '<i class="bi bi-shield-check me-1"></i> Secured';

    const reqQuery = query(
      collection(db, "locationRequests"),
      where("requesterUid", "==", currentUser.uid),
      orderBy("createdAt", "desc")
    );

    onSnapshot(reqQuery, (snap) => {
      const items = snap.docs.map((d) => d.data());
      renderRecentRequests(items);
      if (!activeRequestId && items.length > 0) {
        selectRequest(items[0].requestId);
      }
    });
  } catch (err) {
    els.authBadge.className = "badge text-bg-danger";
    els.authBadge.textContent = "Auth Error";
    showNotice(`Authentication failed: ${err.message}`, "danger");
  }
}

// Form Submit: Create Location Request
els.createForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !db) return;

  els.createBtn.disabled = true;
  const originalLabel = els.createBtn.innerHTML;
  els.createBtn.textContent = "Generating link...";

  try {
    const sharingMode = els.modeLive.checked ? "live" : "one_time";
    const durationMinutes = Number(els.durationSelect.value) || 30;
    const requestId = generateSecureId(16);
    const inviteToken = generateSecureId(32);
    const inviteTokenHash = await sha256Hex(inviteToken);
    const expiresAtMs = Date.now() + durationMinutes * 60_000;
    const shareUrl = buildShareUrl(requestId, inviteToken, sharingMode, expiresAtMs);
    window.sessionStorage.setItem(`saath_link_${requestId}`, shareUrl);
    // Prevent optimistic onSnapshot from revealing the link before server commit completes
    activeRequestId = requestId;

    await setDoc(doc(db, "locationRequests", requestId), {
      requestId,
      requesterUid: currentUser.uid,
      recipientUid: null,
      inviteTokenHash,
      status: "waiting",
      sharingMode,
      durationMinutes,
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(expiresAtMs),
      lastUpdatedAt: serverTimestamp()
    });

    selectRequest(requestId, shareUrl);
    showNotice("Private request link created! Send it via WhatsApp or Copy.", "success");
  } catch (err) {
    activeRequestId = null;
    showNotice(`Failed to create request: ${err.message}`, "danger");
  } finally {
    els.createBtn.disabled = false;
    els.createBtn.innerHTML = originalLabel;
  }
});

// Copy link
els.copyLinkBtn.addEventListener("click", async () => {
  const link = els.generatedLinkInput.value;
  if (!link || link.startsWith("(")) return;
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    els.generatedLinkInput.select();
    document.execCommand("copy");
  }
  const prev = els.copyLinkBtn.innerHTML;
  els.copyLinkBtn.innerHTML = '<i class="bi bi-check2 me-1"></i> Copied';
  setTimeout(() => {
    els.copyLinkBtn.innerHTML = prev;
  }, 1800);
});

// Native share
els.nativeShareBtn.addEventListener("click", async () => {
  const link = els.generatedLinkInput.value;
  if (!link || link.startsWith("(") || typeof navigator.share !== "function") return;
  try {
    await navigator.share({
      title: "SAATH Location Request",
      text: "Please open this link and tap SHARE MY LOCATION so I can find you.",
      url: link
    });
  } catch {
    // User cancelled share sheet
  }
});

// Stop sharing
els.stopSharingBtn.addEventListener("click", async () => {
  if (!activeRequestId || !db) return;
  try {
    await stopSessionRequest(db, activeRequestId);
    showNotice("Location sharing stopped.", "warning");
  } catch (err) {
    showNotice(`Could not stop sharing: ${err.message}`, "danger");
  }
});

// Show Requester's Own Location for distance & line
els.toggleMyLocationBtn.addEventListener("click", async () => {
  els.requesterGeoWarning.classList.add("d-none");
  els.toggleMyLocationBtn.disabled = true;
  try {
    const pos = await getCurrentPositionWithFallback();
    requesterCoords = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude
    };
    saathMap.setRequesterLocation(requesterCoords.lat, requesterCoords.lng);
    els.toggleMyLocationBtn.innerHTML = '<i class="bi bi-check-circle-fill text-success me-1"></i> My Location Shown';
    refreshTelemetryUI();
    if (activeLocationData) {
      saathMap.fitBothLocations();
    }
  } catch (err) {
    els.requesterGeoWarning.textContent =
      err.saathCode === "PERMISSION_DENIED"
        ? "Your browser location permission is off. You can still view your family member's location without enabling yours."
        : "Could not read your current location right now.";
    els.requesterGeoWarning.classList.remove("d-none");
  } finally {
    els.toggleMyLocationBtn.disabled = false;
  }
});

els.recenterRecipientBtn.addEventListener("click", () => saathMap.recenterOnRecipient());
els.fitBothBtn.addEventListener("click", () => saathMap.fitBothLocations());

// Keep relative "Last updated" & expiry countdown fresh every 5s
setInterval(() => {
  if (activeRequestData) {
    refreshTelemetryUI();
  }
}, 5000);

initDashboard();
