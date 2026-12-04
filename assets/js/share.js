/**
 * SAATH — Elderly User Sharing Controller (share.html)
 * Prioritizes instant user-gesture geolocation, clear EN/HI guidance,
 * Web Speech voice assistance, live throttling, and offline buffering.
 */

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, isAppReady } from "./firebase-init.js";
import { ensureAnonymousAuth } from "./auth.js";
import {
  getCurrentPositionWithFallback,
  startLiveWatch,
  requestWakeLock,
  releaseWakeLock
} from "./location.js";
import { isSpeechSupported, speakText, stopSpeaking } from "./voice.js";
import {
  haversineDistanceMeters,
  formatRelativeTime,
  toMillis,
  getEffectiveStatus
} from "./utils.js";

const COPY = {
  en: {
    heading: "Your family wants to find you",
    description: "Press the button below to share your current location with your family.",
    shareBtn: "SHARE MY LOCATION",
    sharingProgressBtn: "GETTING YOUR LOCATION...",
    trustNote: "Your location will only be shared after your permission.",
    voiceBtn: "Listen to Instructions",
    voiceStopBtn: "Stop Voice",
    voiceSpokenText:
      "Your family wants to find you. Press the large green button labeled Share My Location, and tap Allow when your phone asks for location permission.",
    voiceUnsupported:
      "Voice assistance is not supported on this browser. Please follow the steps written on screen.",
    liveConsent:
      "Live Sharing: Your location will update automatically while this screen stays open. You can press STOP SHARING anytime.",
    permissionPromptHint:
      "Your browser will now ask for permission to share your location. Please tap Allow.",
    successTitle: "Location Shared!",
    successOneTime:
      "Your location has been shared successfully. Your family can now find you.",
    successLive:
      "Your live location sharing is now active. Your family can see your updates.",
    liveActiveTitle: "Live Sharing is Active",
    liveActiveHint: "Please keep this page open on your phone so your family sees updates.",
    liveLastSentLabel: "Last updated:",
    stopBtn: "STOP SHARING",
    errPermissionDenied:
      "Location permission is required. Please allow location access in your browser settings.",
    errGpsUnavailable:
      "Unable to get your location. Please try again outside or check your location settings.",
    errOffline: "Internet connection required. Please reconnect and try again.",
    errOfflineLive:
      "Internet connection lost. Waiting to reconnect so updates can resume..."
  },
  hi: {
    heading: "आपका परिवार आपको ढूँढना चाहता है",
    description:
      "अपने परिवार के साथ अपनी अभी की लोकेशन शेयर करने के लिए नीचे दिया गया बड़ा बटन दबाएं।",
    shareBtn: "मेरी लोकेशन शेयर करें",
    sharingProgressBtn: "लोकेशन प्राप्त हो रही है...",
    trustNote: "आपकी अनुमति मिलने के बाद ही आपकी लोकेशन शेयर की जाएगी।",
    voiceBtn: "निर्देश सुनें (आवाज़)",
    voiceStopBtn: "आवाज़ बंद करें",
    voiceSpokenText:
      "Apni location share karne ke liye neeche diye gaye bade button ko dabayein. Jab phone permission maange, to Allow par dabayein.",
    voiceUnsupported:
      "इस ब्राउज़र में आवाज़ की सुविधा उपलब्ध नहीं है। कृपया स्क्रीन पर लिखे निर्देश पढ़ें।",
    liveConsent:
      "लाइव शेयरिंग: जब तक यह पेज खुला रहेगा, आपकी लोकेशन अपने-आप अपडेट होती रहेगी। आप कभी भी रोक सकते हैं।",
    permissionPromptHint:
      "अब आपका फोन लोकेशन की अनुमति मांगेगा। कृपया Allow (अनुमति दें) दबाएं।",
    successTitle: "लोकेशन शेयर हो गई!",
    successOneTime:
      "आपकी लोकेशन सफलतापूर्वक शेयर हो गई है। अब आपका परिवार आपको ढूँढ सकता है।",
    successLive:
      "आपकी लाइव लोकेशन शेयरिंग चालू हो गई है। आपका परिवार आपको देख सकता है।",
    liveActiveTitle: "लाइव शेयरिंग चालू है",
    liveActiveHint: "कृपया इस पेज को खुला रखें ताकि परिवार को सही लोकेशन मिलती रहे।",
    liveLastSentLabel: "आखिरी अपडेट:",
    stopBtn: "शेयर करना बंद करें",
    errPermissionDenied:
      "लोकेशन की अनुमति आवश्यक है। कृपया अपने ब्राउज़र की सेटिंग में जाकर लोकेशन की अनुमति दें।",
    errGpsUnavailable:
      "आपकी लोकेशन नहीं मिल पा रही है। कृपया बाहर खुले में प्रयास करें या फोन की लोकेशन सेटिंग जांचें।",
    errOffline: "इंटरनेट कनेक्शन आवश्यक है। कृपया इंटरनेट चालू करें और फिर प्रयास करें।",
    errOfflineLive:
      "इंटरनेट कनेक्शन टूट गया है। जुड़ने पर लोकेशन अपने-आप फिर से भेजी जाएगी..."
  }
};

const params = new URLSearchParams(window.location.search);
const requestId = params.get("r") || "";
const inviteToken = params.get("t") || "";
const modeHint = params.get("m") === "live" ? "live" : "one_time";
const expiresHintMs = Number(params.get("e")) || 0;
const emulatorSuffix = params.get("emulator") === "1" ? "&emulator=1" : "";

function redirectExpired(reason) {
  window.location.replace(`./expired.html?reason=${encodeURIComponent(reason)}`);
}

// Validate URL parameters immediately before rendering interaction
if (requestId.length < 16 || inviteToken.length < 16) {
  redirectExpired("invalid");
}
if (expiresHintMs > 0 && Date.now() >= expiresHintMs) {
  redirectExpired("expired");
}

const els = {
  langEnBtn: document.getElementById("langEnBtn"),
  langHiBtn: document.getElementById("langHiBtn"),
  offlineBanner: document.getElementById("offlineBanner"),
  offlineBannerText: document.getElementById("offlineBannerText"),
  voiceAssistBtn: document.getElementById("voiceAssistBtn"),
  voiceBtnText: document.getElementById("voiceBtnText"),
  voiceFallbackText: document.getElementById("voiceFallbackText"),
  requestStateSection: document.getElementById("requestStateSection"),
  elderlyHeading: document.getElementById("elderlyHeading"),
  elderlyDescription: document.getElementById("elderlyDescription"),
  liveModeConsentBox: document.getElementById("liveModeConsentBox"),
  liveModeConsentText: document.getElementById("liveModeConsentText"),
  shareFeedbackBox: document.getElementById("shareFeedbackBox"),
  shareLocationBtn: document.getElementById("shareLocationBtn"),
  shareBtnLabel: document.getElementById("shareBtnLabel"),
  elderlyTrustText: document.getElementById("elderlyTrustText"),
  activeSharingSection: document.getElementById("activeSharingSection"),
  successHeading: document.getElementById("successHeading"),
  successMessageText: document.getElementById("successMessageText"),
  liveActiveInfoCard: document.getElementById("liveActiveInfoCard"),
  liveActiveTitle: document.getElementById("liveActiveTitle"),
  liveActiveHint: document.getElementById("liveActiveHint"),
  liveLastSentLabel: document.getElementById("liveLastSentLabel"),
  liveLastSentValue: document.getElementById("liveLastSentValue"),
  liveAccuracyValue: document.getElementById("liveAccuracyValue"),
  stopSharingWrapper: document.getElementById("stopSharingWrapper"),
  stopSharingElderlyBtn: document.getElementById("stopSharingElderlyBtn"),
  stopBtnLabel: document.getElementById("stopBtnLabel")
};

let lang = "en";
let isSpeaking = false;
let isSharingInProgress = false;
let hasClaimedSession = false;
let activeMode = modeHint;
let sessionExpiresAtMs = expiresHintMs;
let liveWatchHandle = null;
let wakeLockSentinel = null;
let unsubSession = null;
let expiryTimerId = null;

// Live throttling & offline buffering state
let lastSentCoords = null;
let lastSentTimeMs = 0;
let bufferedOfflineCoords = null;
let lastLiveUpdatedAtMs = 0;

function showFeedback(text, variant = "info") {
  els.shareFeedbackBox.className = `elderly-alert elderly-alert-${variant} mb-4`;
  els.shareFeedbackBox.textContent = text;
  els.shareFeedbackBox.classList.remove("d-none");
}

function hideFeedback() {
  els.shareFeedbackBox.classList.add("d-none");
}

function applyLanguage(nextLang) {
  lang = nextLang === "hi" ? "hi" : "en";
  const t = COPY[lang];

  els.langEnBtn.classList.toggle("active", lang === "en");
  els.langEnBtn.setAttribute("aria-pressed", String(lang === "en"));
  els.langHiBtn.classList.toggle("active", lang === "hi");
  els.langHiBtn.setAttribute("aria-pressed", String(lang === "hi"));

  els.elderlyHeading.textContent = t.heading;
  els.elderlyDescription.textContent = t.description;
  els.shareBtnLabel.textContent = isSharingInProgress ? t.sharingProgressBtn : t.shareBtn;
  els.elderlyTrustText.textContent = t.trustNote;
  els.liveModeConsentText.textContent = t.liveConsent;
  els.voiceBtnText.textContent = isSpeaking ? t.voiceStopBtn : t.voiceBtn;
  els.successHeading.textContent = t.successTitle;
  els.successMessageText.textContent =
    activeMode === "live" ? t.successLive : t.successOneTime;
  els.liveActiveTitle.textContent = t.liveActiveTitle;
  els.liveActiveHint.textContent = t.liveActiveHint;
  els.liveLastSentLabel.textContent = t.liveLastSentLabel;
  els.stopBtnLabel.textContent = t.stopBtn;
  els.offlineBannerText.textContent = liveWatchHandle ? t.errOfflineLive : t.errOffline;

  if (!isSpeechSupported()) {
    els.voiceFallbackText.textContent = t.voiceUnsupported;
    els.voiceFallbackText.classList.remove("d-none");
  }
}

function updateOnlineState() {
  const t = COPY[lang];
  if (!navigator.onLine) {
    els.offlineBannerText.textContent = liveWatchHandle ? t.errOfflineLive : t.errOffline;
    els.offlineBanner.classList.remove("d-none");
  } else {
    els.offlineBanner.classList.add("d-none");
    if (bufferedOfflineCoords && liveWatchHandle) {
      flushLocationUpdate(bufferedOfflineCoords).catch(() => {});
      bufferedOfflineCoords = null;
    }
  }
}

async function cleanupLiveResources() {
  if (liveWatchHandle) {
    liveWatchHandle.stop();
    liveWatchHandle = null;
  }
  if (expiryTimerId) {
    clearTimeout(expiryTimerId);
    expiryTimerId = null;
  }
  await releaseWakeLock(wakeLockSentinel);
  wakeLockSentinel = null;
}

function scheduleExpiryGuard(expMs) {
  if (!expMs) return;
  if (expiryTimerId) clearTimeout(expiryTimerId);
  const remaining = expMs - Date.now();
  if (remaining <= 0) {
    cleanupLiveResources().then(() => redirectExpired("expired"));
    return;
  }
  expiryTimerId = setTimeout(async () => {
    await cleanupLiveResources();
    redirectExpired("expired");
  }, remaining);
}

async function writeCoordinates(coords) {
  const locRef = doc(db, "locations", requestId);
  await setDoc(locRef, {
    requestId,
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: typeof coords.accuracy === "number" ? coords.accuracy : 0,
    updatedAt: serverTimestamp()
  });

  lastSentCoords = { lat: coords.latitude, lng: coords.longitude };
  lastSentTimeMs = Date.now();
  lastLiveUpdatedAtMs = Date.now();
  els.liveLastSentValue.textContent = formatRelativeTime(lastLiveUpdatedAtMs);
  els.liveAccuracyValue.textContent =
    typeof coords.accuracy === "number" ? `±${Math.round(coords.accuracy)} m` : "";
}

async function flushLocationUpdate(coords) {
  if (sessionExpiresAtMs && Date.now() >= sessionExpiresAtMs) {
    await cleanupLiveResources();
    redirectExpired("expired");
    return;
  }
  if (!navigator.onLine) {
    bufferedOfflineCoords = coords;
    updateOnlineState();
    return;
  }
  await writeCoordinates(coords);
}

function startLiveLocationLoop(initialCoords) {
  activeMode = "live";
  els.requestStateSection.classList.add("d-none");
  els.activeSharingSection.classList.remove("d-none");
  els.liveActiveInfoCard.classList.remove("d-none");
  els.stopSharingWrapper.classList.remove("d-none");
  els.successMessageText.textContent = COPY[lang].successLive;

  if (initialCoords) {
    lastLiveUpdatedAtMs = Date.now();
    els.liveLastSentValue.textContent = "Just now";
    els.liveAccuracyValue.textContent =
      typeof initialCoords.accuracy === "number"
        ? `±${Math.round(initialCoords.accuracy)} m`
        : "";
  }

  requestWakeLock().then((s) => {
    wakeLockSentinel = s;
  });

  scheduleExpiryGuard(sessionExpiresAtMs);

  liveWatchHandle = startLiveWatch({
    async onPosition(pos) {
      const c = pos.coords;
      const now = Date.now();
      const movedMeters = lastSentCoords
        ? haversineDistanceMeters(
            lastSentCoords.lat,
            lastSentCoords.lng,
            c.latitude,
            c.longitude
          )
        : Infinity;

      // Smart throttling to respect battery and Firestore Spark free-tier write quotas
      if (movedMeters < 10 && now - lastSentTimeMs < 8000) {
        return;
      }

      try {
        await flushLocationUpdate(c);
      } catch (err) {
        if (err && err.code === "permission-denied") {
          await cleanupLiveResources();
          redirectExpired("stopped");
        }
      }
    },
    onError(code) {
      if (code === "PERMISSION_DENIED") {
        cleanupLiveResources().then(() => redirectExpired("denied"));
      }
    }
  });
}

function subscribeToOwnRequestUpdates() {
  if (unsubSession) return;
  const reqRef = doc(db, "locationRequests", requestId);
  unsubSession = onSnapshot(reqRef, async (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();
    activeMode = data.sharingMode || activeMode;
    sessionExpiresAtMs = toMillis(data.expiresAt) || sessionExpiresAtMs;
    const status = getEffectiveStatus(data);

    if (status === "stopped") {
      await cleanupLiveResources();
      redirectExpired("stopped");
    } else if (status === "expired") {
      await cleanupLiveResources();
      redirectExpired("expired");
    }
  });
}

async function handleShareClick() {
  if (isSharingInProgress) return;
  const t = COPY[lang];

  if (!isAppReady || !auth || !db) {
    showFeedback("Application is not connected to Firebase yet.", "danger");
    return;
  }

  if (!navigator.onLine) {
    showFeedback(t.errOffline, "warning");
    return;
  }

  isSharingInProgress = true;
  els.shareLocationBtn.disabled = true;
  els.shareBtnLabel.textContent = t.sharingProgressBtn;
  showFeedback(t.permissionPromptHint, "info");

  try {
    // Call geolocation immediately within user click gesture
    const pos = await getCurrentPositionWithFallback();

    if (!navigator.onLine) {
      throw Object.assign(new Error("Offline"), { saathCode: "OFFLINE" });
    }

    const user = await ensureAnonymousAuth(auth);
    const reqRef = doc(db, "locationRequests", requestId);

    // Claim session if not already claimed by this browser
    if (!hasClaimedSession) {
      try {
        await updateDoc(reqRef, {
          recipientUid: user.uid,
          claimedToken: inviteToken,
          status: activeMode === "live" ? "live" : "accepted",
          lastUpdatedAt: serverTimestamp()
        });
        hasClaimedSession = true;
      } catch (claimErr) {
        if (claimErr && claimErr.code === "permission-denied") {
          redirectExpired("invalid");
          return;
        }
        throw claimErr;
      }
    }

    // Write obtained coordinates
    await writeCoordinates(pos.coords);
    subscribeToOwnRequestUpdates();

    if (activeMode === "one_time") {
      await updateDoc(reqRef, {
        status: "completed",
        lastUpdatedAt: serverTimestamp()
      });
      els.requestStateSection.classList.add("d-none");
      els.activeSharingSection.classList.remove("d-none");
      els.liveActiveInfoCard.classList.add("d-none");
      els.stopSharingWrapper.classList.add("d-none");
      els.successMessageText.textContent = COPY[lang].successOneTime;
    } else {
      startLiveLocationLoop(pos.coords);
    }
  } catch (err) {
    const code = err?.saathCode;
    if (code === "PERMISSION_DENIED") {
      showFeedback(t.errPermissionDenied, "danger");
    } else if (code === "OFFLINE") {
      showFeedback(t.errOffline, "warning");
    } else if (code === "GPS_UNAVAILABLE" || code === "TIMEOUT") {
      showFeedback(t.errGpsUnavailable, "warning");
    } else {
      showFeedback(t.errGpsUnavailable, "danger");
    }
  } finally {
    isSharingInProgress = false;
    els.shareLocationBtn.disabled = false;
    els.shareBtnLabel.textContent = COPY[lang].shareBtn;
  }
}

async function initSharePage() {
  if (modeHint === "live") {
    els.liveModeConsentBox.classList.remove("d-none");
  }
  applyLanguage("en");
  updateOnlineState();

  window.addEventListener("online", updateOnlineState);
  window.addEventListener("offline", updateOnlineState);

  if (!isAppReady || !auth || !db) {
    return;
  }

  // Silently authenticate & check if this same device already claimed this request
  try {
    await ensureAnonymousAuth(auth);
    const reqRef = doc(db, "locationRequests", requestId);
    const snap = await getDoc(reqRef);
    if (snap.exists()) {
      const data = snap.data();
      hasClaimedSession = true;
      activeMode = data.sharingMode || activeMode;
      sessionExpiresAtMs = toMillis(data.expiresAt) || sessionExpiresAtMs;
      const status = getEffectiveStatus(data);

      if (status === "stopped") {
        redirectExpired("stopped");
        return;
      }
      if (status === "expired") {
        redirectExpired("expired");
        return;
      }
      if (status === "completed") {
        els.requestStateSection.classList.add("d-none");
        els.activeSharingSection.classList.remove("d-none");
        els.successMessageText.textContent = COPY[lang].successOneTime;
        return;
      }
      if (status === "live") {
        subscribeToOwnRequestUpdates();
        startLiveLocationLoop(null);
      }
    }
  } catch {
    // Normal for first-time recipient: getDoc is denied until claimed on button press
  }
}

// Language buttons
els.langEnBtn.addEventListener("click", () => {
  stopSpeaking();
  isSpeaking = false;
  applyLanguage("en");
});

els.langHiBtn.addEventListener("click", () => {
  stopSpeaking();
  isSpeaking = false;
  applyLanguage("hi");
});

// Voice assistance button
els.voiceAssistBtn.addEventListener("click", () => {
  const t = COPY[lang];
  if (!isSpeechSupported()) {
    els.voiceFallbackText.textContent = t.voiceUnsupported;
    els.voiceFallbackText.classList.remove("d-none");
    return;
  }

  if (isSpeaking) {
    stopSpeaking();
    isSpeaking = false;
    els.voiceBtnText.textContent = t.voiceBtn;
    return;
  }

  speakText(t.voiceSpokenText, lang, {
    onStart() {
      isSpeaking = true;
      els.voiceBtnText.textContent = COPY[lang].voiceStopBtn;
    },
    onEnd() {
      isSpeaking = false;
      els.voiceBtnText.textContent = COPY[lang].voiceBtn;
    },
    onError() {
      isSpeaking = false;
      els.voiceBtnText.textContent = COPY[lang].voiceBtn;
    }
  });
});

// Primary Share Button
els.shareLocationBtn.addEventListener("click", handleShareClick);

// Stop Live Sharing Button
els.stopSharingElderlyBtn.addEventListener("click", async () => {
  els.stopSharingElderlyBtn.disabled = true;
  try {
    await cleanupLiveResources();
    if (db) {
      await updateDoc(doc(db, "locationRequests", requestId), {
        status: "stopped",
        lastUpdatedAt: serverTimestamp()
      });
    }
    redirectExpired("stopped");
  } catch {
    window.location.replace(`./expired.html?reason=stopped${emulatorSuffix}`);
  }
});

// Refresh relative timestamp during live sharing
setInterval(() => {
  if (lastLiveUpdatedAtMs > 0) {
    els.liveLastSentValue.textContent = formatRelativeTime(lastLiveUpdatedAtMs);
  }
}, 5000);

hideFeedback();
initSharePage();
