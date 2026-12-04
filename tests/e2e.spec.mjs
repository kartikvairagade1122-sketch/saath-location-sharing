import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE_URL = "http://127.0.0.1:5000";

const browser = await chromium.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true
});

const report = [];
function record(id, name, status, detail = "") {
  report.push({ id, name, status, detail });
  console.log(`${status}: [${id}] ${name}${detail ? ` — ${detail}` : ""}`);
}

try {
  // -------------------------------------------------------------------------
  // 1. Requester creates One-Time Request & verifies WhatsApp / Copy / Map
  // -------------------------------------------------------------------------
  const requesterCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    permissions: ["geolocation", "clipboard-read", "clipboard-write"],
    geolocation: { latitude: 28.628, longitude: 77.215, accuracy: 20 }
  });
  const reqPage = await requesterCtx.newPage();
  const reqErrors = [];
  reqPage.on("pageerror", (e) => reqErrors.push(e.message));
  reqPage.on("console", (msg) => {
    if (msg.type() === "error") console.error("[reqPage console.error]", msg.text());
  });
  reqPage.on("response", (res) => {
    if (res.status() >= 400) console.log(`[reqPage HTTP ${res.status()}] ${res.url()}`);
  });

  await reqPage.goto(`${BASE_URL}/dashboard.html?emulator=1`, { waitUntil: "domcontentloaded" });
  await reqPage.waitForFunction(
    () => document.getElementById("authStatusBadge")?.textContent?.includes("Emulator Ready"),
    { timeout: 15000 }
  );
  record("E2E-01", "Requester Anonymous Auth connects", "PASS");

  await reqPage.click("#createRequestBtn");
  await reqPage.waitForSelector("#shareLinkCard:not(.d-none)", { timeout: 10000 });

  const oneTimeLink = await reqPage.inputValue("#generatedLinkInput");
  assert.ok(oneTimeLink.includes("/share.html?r="), "Share URL generated");
  assert.ok(oneTimeLink.includes("&t="), "Invite token included");
  record("E2E-02", "One-time request link generation", "PASS");

  const waHref = await reqPage.getAttribute("#whatsappShareBtn", "href");
  assert.ok(waHref.startsWith("https://wa.me/?text="), "WhatsApp share URL valid");
  await reqPage.click("#copyLinkBtn");
  const copiedText = await reqPage.evaluate(() => navigator.clipboard.readText());
  assert.equal(copiedText, oneTimeLink);
  record("E2E-03", "Copy link & WhatsApp share URL", "PASS");

  // -------------------------------------------------------------------------
  // 2. Elderly Recipient opens link on Android viewport (360x800), tests EN/HI + Share
  // -------------------------------------------------------------------------
  const recipientCtx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    permissions: ["geolocation"],
    geolocation: { latitude: 28.6315, longitude: 77.2167, accuracy: 14 }
  });
  const sharePage = await recipientCtx.newPage();
  const shareErrors = [];
  sharePage.on("pageerror", (e) => shareErrors.push(e.message));

  await sharePage.goto(oneTimeLink, { waitUntil: "domcontentloaded" });
  assert.equal(
    await sharePage.textContent("#elderlyHeading"),
    "Your family wants to find you"
  );

  // Test Hindi toggle & voice button
  await sharePage.click("#langHiBtn");
  assert.ok(
    (await sharePage.textContent("#elderlyHeading")).includes("परिवार"),
    "Hindi heading rendered"
  );
  await sharePage.click("#voiceAssistBtn");
  await sharePage.click("#langEnBtn");
  assert.equal(
    await sharePage.textContent("#shareBtnLabel"),
    "SHARE MY LOCATION"
  );
  record("E2E-04", "Elderly UI English/Hindi toggle & voice trigger", "PASS");

  // Share one-time location
  await sharePage.click("#shareLocationBtn");
  await sharePage.waitForSelector("#activeSharingSection:not(.d-none)", { timeout: 15000 });
  const successMsg = (await sharePage.textContent("#successMessageText")).trim();
  assert.equal(
    successMsg,
    "Your location has been shared successfully. Your family can now find you."
  );
  record("E2E-05", "One-time location sharing succeeds on Android viewport", "PASS");

  // Verify Requester receives coordinates, accuracy, distance & Google Maps link
  await reqPage.waitForFunction(
    () => document.getElementById("metricStatus")?.textContent?.trim() === "Location received",
    { timeout: 15000 }
  );
  const gmapsHref = await reqPage.getAttribute("#googleMapsDirBtn", "href");
  assert.ok(
    decodeURIComponent(gmapsHref).includes("28.6315,77.2167"),
    `Google Maps link updated: ${gmapsHref}`
  );
  await reqPage.click("#toggleMyLocationBtn");
  await reqPage.waitForFunction(
    () => {
      const d = document.getElementById("metricDistance")?.textContent?.trim();
      return d && d !== "--" && d !== "Enable My Loc";
    },
    { timeout: 10000 }
  );
  const distText = (await reqPage.textContent("#metricDistance")).trim();
  record("E2E-06", "Requester receives location, map marker, distance & directions", "PASS", `Distance=${distText}`);

  // -------------------------------------------------------------------------
  // 3. Replay Attack Check: Another browser cannot reuse claimed invite link
  // -------------------------------------------------------------------------
  const replayCtx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    permissions: ["geolocation"],
    geolocation: { latitude: 19.076, longitude: 72.8777, accuracy: 20 }
  });
  const replayPage = await replayCtx.newPage();
  await replayPage.goto(oneTimeLink, { waitUntil: "domcontentloaded" });
  await replayPage.click("#shareLocationBtn");
  await replayPage.waitForURL(/expired\.html\?reason=invalid/, { timeout: 15000 });
  record("E2E-07", "Replaying an already-claimed invite link is blocked", "PASS");
  await replayCtx.close();

  // -------------------------------------------------------------------------
  // 4. Live Sharing Mode + Coordinate Movement + Requester Stop Sharing
  // -------------------------------------------------------------------------
  await reqPage.click("label[for='modeLive']");
  await reqPage.selectOption("#durationSelect", "15");
  await reqPage.click("#createRequestBtn");
  await reqPage.waitForFunction(
    (prev) => document.getElementById("generatedLinkInput")?.value !== prev,
    oneTimeLink,
    { timeout: 10000 }
  );
  const liveLink = await reqPage.inputValue("#generatedLinkInput");

  const liveCtx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    permissions: ["geolocation"],
    geolocation: { latitude: 28.6139, longitude: 77.209, accuracy: 12 }
  });
  const livePage = await liveCtx.newPage();
  await livePage.goto(liveLink, { waitUntil: "domcontentloaded" });
  await livePage.waitForSelector("#liveModeConsentBox:not(.d-none)");
  await livePage.click("#shareLocationBtn");
  await livePage.waitForSelector("#stopSharingWrapper:not(.d-none)", { timeout: 15000 });

  await reqPage.waitForFunction(
    () => document.getElementById("metricStatus")?.textContent?.trim() === "Live sharing active",
    { timeout: 15000 }
  );
  record("E2E-08", "Live sharing mode activates with STOP button", "PASS");

  // Simulate recipient moving >100m
  await liveCtx.setGeolocation({ latitude: 28.616, longitude: 77.211, accuracy: 9 });
  await reqPage.waitForFunction(
    () => document.getElementById("mapSubtitle")?.textContent?.includes("28.61600"),
    { timeout: 15000 }
  );
  record("E2E-09", "Live sharing streams updated coordinates to requester", "PASS");

  // Requester stops session -> recipient stops & redirects
  await reqPage.click("#stopSharingBtn");
  await livePage.waitForURL(/expired\.html\?reason=stopped/, { timeout: 15000 });
  await reqPage.waitForFunction(
    () => document.getElementById("metricStatus")?.textContent?.trim() === "Sharing stopped",
    { timeout: 10000 }
  );
  record("E2E-10", "Requester Stop Sharing halts recipient live session", "PASS");
  await liveCtx.close();

  // -------------------------------------------------------------------------
  // 5. Permission Denied, Offline, Invalid & Expired Edge Cases
  // -------------------------------------------------------------------------
  const deniedCtx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    permissions: []
  });
  const deniedPage = await deniedCtx.newPage();
  await deniedPage.goto(
    `${BASE_URL}/share.html?r=validreqid_1234567890&t=validtoken_1234567890&emulator=1`,
    { waitUntil: "domcontentloaded" }
  );
  await deniedPage.click("#shareLocationBtn");
  await deniedPage.waitForSelector("#shareFeedbackBox:not(.d-none)", { timeout: 10000 });
  const deniedMsg = (await deniedPage.textContent("#shareFeedbackBox")).trim();
  assert.equal(
    deniedMsg,
    "Location permission is required. Please allow location access in your browser settings."
  );
  record("E2E-11", "Permission denied shows clear user instructions", "PASS");

  // Offline handling
  await deniedCtx.setOffline(true);
  await deniedPage.waitForSelector("#offlineBanner:not(.d-none)", { timeout: 5000 });
  record("E2E-12", "Offline disconnection banner activates", "PASS");
  await deniedCtx.close();

  // Invalid & expired URLs
  const edgePage = await recipientCtx.newPage();
  await edgePage.goto(`${BASE_URL}/share.html?r=bad&t=bad`, { waitUntil: "domcontentloaded" });
  assert.ok(edgePage.url().includes("expired.html?reason=invalid"));
  await edgePage.goto(`${BASE_URL}/share.html?r=validreqid_1234567890&t=validtoken_1234567890&e=1000`, {
    waitUntil: "domcontentloaded"
  });
  assert.ok(edgePage.url().includes("expired.html?reason=expired"));
  record("E2E-13", "Invalid and expired link redirects handled cleanly", "PASS");

  // -------------------------------------------------------------------------
  // 6. Dedicated Tracking Page Check (tracking.html)
  // -------------------------------------------------------------------------
  const trackHref = await reqPage.getAttribute("#openTrackingPageBtn", "href");
  const trackPage = await requesterCtx.newPage();
  await trackPage.goto(trackHref, { waitUntil: "domcontentloaded" });
  await trackPage.waitForFunction(
    () => document.getElementById("trackingStatusPill")?.textContent?.trim() === "Sharing stopped",
    { timeout: 10000 }
  );
  record("E2E-14", "Dedicated tracking.html renders active/stopped session telemetry", "PASS");
  await trackPage.close();

  assert.equal(reqErrors.length, 0, `Unexpected dashboard errors: ${reqErrors.join("; ")}`);
  assert.equal(shareErrors.length, 0, `Unexpected share page errors: ${shareErrors.join("; ")}`);

  await recipientCtx.close();
  await requesterCtx.close();

  console.log(`\nALL ${report.length} E2E BROWSER TESTS PASSED.`);
} finally {
  await browser.close();
}
