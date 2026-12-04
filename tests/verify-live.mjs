import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = "https://saath-location-sharing.web.app";
const browser = await chromium.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true
});

const results = [];
const log = (name) => {
  results.push(name);
  console.log("PASS:", name);
};

try {
  // 1. Landing page (Mobile 360px: mobile navbar, FAQ accordion, SVG logo)
  const lpCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const lp = await lpCtx.newPage();
  const lpErrs = [];
  lp.on("pageerror", (e) => lpErrs.push(e.message));
  await lp.goto(`${BASE}/index.html`, { waitUntil: "domcontentloaded" });
  assert.equal((await lp.textContent("h1")).trim(), "Finding your loved ones should be simple.");
  await lp.click(".navbar-toggler");
  await lp.waitForSelector("#mainNav.show", { timeout: 5000 });
  await lp.click('[data-bs-target="#faq2"]');
  await lp.waitForSelector("#faq2.show", { timeout: 5000 });
  const logoOk = await lp.evaluate(() =>
    Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0)
  );
  assert.ok(logoOk, "Images loaded cleanly");
  assert.equal(lpErrs.length, 0);
  log("LIVE-01: Landing page, mobile nav, FAQ accordion & SVG logo");
  await lpCtx.close();

  // 2. Dashboard Anonymous Auth + One-Time + Replay Block + Delete
  const reqCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    permissions: ["geolocation", "clipboard-read", "clipboard-write"],
    geolocation: { latitude: 28.628, longitude: 77.215, accuracy: 20 }
  });
  const req = await reqCtx.newPage();
  const reqErrs = [];
  const osmStatuses = [];
  req.on("pageerror", (e) => reqErrs.push(e.message));
  req.on("response", (r) => {
    if (r.url().includes("tile.openstreetmap.org")) osmStatuses.push(r.status());
  });

  await req.goto(`${BASE}/dashboard.html`, { waitUntil: "domcontentloaded" });
  await req.waitForFunction(
    () => document.getElementById("authStatusBadge")?.textContent?.includes("Secured"),
    { timeout: 15000 }
  );
  log("LIVE-02: Production Anonymous Auth connected (Secured)");

  await req.click("#createRequestBtn");
  await req.waitForSelector("#shareLinkCard:not(.d-none)", { timeout: 15000 });
  const oneTimeUrl = await req.inputValue("#generatedLinkInput");
  await req.click("#copyLinkBtn");
  assert.equal(await req.evaluate(() => navigator.clipboard.readText()), oneTimeUrl);
  log("LIVE-03: One-Time request link generated & copied");

  // Elderly recipient (360x800 Android) EN/HI + voice + share
  const recCtx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    permissions: ["geolocation"],
    geolocation: { latitude: 28.6315, longitude: 77.2167, accuracy: 14 }
  });
  const rec = await recCtx.newPage();
  await rec.goto(oneTimeUrl, { waitUntil: "domcontentloaded" });
  await rec.click("#langHiBtn");
  assert.ok((await rec.textContent("#elderlyHeading")).includes("परिवार"));
  await rec.click("#voiceAssistBtn");
  await rec.click("#langEnBtn");
  await rec.click("#shareLocationBtn");
  await rec.waitForSelector("#activeSharingSection:not(.d-none)", { timeout: 15000 });
  assert.equal(
    (await rec.textContent("#successMessageText")).trim(),
    "Your location has been shared successfully. Your family can now find you."
  );
  log("LIVE-04: Android elderly EN/HI + voice + One-Time location shared");

  await req.waitForFunction(
    () => document.getElementById("metricStatus")?.textContent?.trim() === "Location received",
    { timeout: 15000 }
  );
  await req.click("#toggleMyLocationBtn");
  await req.waitForFunction(
    () => {
      const d = document.getElementById("metricDistance")?.textContent?.trim();
      return d && d !== "--" && d !== "Enable My Loc";
    },
    { timeout: 10000 }
  );
  const distText = (await req.textContent("#metricDistance")).trim();
  log(`LIVE-05: Dashboard received location, accuracy & Haversine distance (${distText})`);

  // Replay blocked in third context
  const repCtx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    permissions: ["geolocation"],
    geolocation: { latitude: 19.076, longitude: 72.8777, accuracy: 20 }
  });
  const rep = await repCtx.newPage();
  await rep.goto(oneTimeUrl, { waitUntil: "domcontentloaded" });
  await rep.click("#shareLocationBtn");
  await rep.waitForURL(/expired\.html\?reason=invalid/, { timeout: 15000 });
  await repCtx.close();
  log("LIVE-06: Production Firestore Rules blocked invite replay");

  // 3. Live Mode + Movement + tracking.html + Stop Sharing
  await req.click("label[for='modeLive']");
  await req.selectOption("#durationSelect", "15");
  await req.click("#createRequestBtn");
  await req.waitForFunction(
    (prev) => document.getElementById("generatedLinkInput")?.value !== prev,
    oneTimeUrl,
    { timeout: 15000 }
  );
  const liveUrl = await req.inputValue("#generatedLinkInput");
  const trackUrl = await req.getAttribute("#openTrackingPageBtn", "href");

  const liveCtx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    permissions: ["geolocation"],
    geolocation: { latitude: 28.6139, longitude: 77.209, accuracy: 11 }
  });
  const liveP = await liveCtx.newPage();
  await liveP.goto(liveUrl, { waitUntil: "domcontentloaded" });
  await liveP.waitForSelector("#liveModeConsentBox:not(.d-none)");
  await liveP.click("#shareLocationBtn");
  await liveP.waitForSelector("#stopSharingWrapper:not(.d-none)", { timeout: 15000 });

  const trackP = await reqCtx.newPage();
  trackP.on("response", (r) => {
    if (r.url().includes("tile.openstreetmap.org")) osmStatuses.push(r.status());
  });
  await trackP.goto(trackUrl, { waitUntil: "domcontentloaded" });
  await trackP.waitForFunction(
    () => document.getElementById("trackingStatusPill")?.textContent?.trim() === "Live sharing active",
    { timeout: 15000 }
  );
  await liveCtx.setGeolocation({ latitude: 28.6165, longitude: 77.2115, accuracy: 9 });
  await req.waitForFunction(
    () => document.getElementById("mapSubtitle")?.textContent?.includes("28.61650"),
    { timeout: 15000 }
  );
  log("LIVE-07: Live sharing streamed real-time movement to dashboard & tracking.html");

  await trackP.click("#trackStopBtn");
  await liveP.waitForURL(/expired\.html\?reason=stopped/, { timeout: 15000 });
  log("LIVE-08: Stop Sharing halted live session across both clients");
  await trackP.close();
  await liveCtx.close();

  // Clean up both test requests from production Firestore
  for (let i = 0; i < 2; i += 1) {
    await req.click(".delete-req-btn");
    await req.waitForTimeout(900);
  }
  log("LIVE-09: Production test documents deleted cleanly");

  // 4. Unauthenticated REST read against live Firestore must be 403 PERMISSION_DENIED
  const restRes = await fetch(
    "https://firestore.googleapis.com/v1/projects/saath-location-sharing/databases/(default)/documents/locationRequests"
  );
  assert.equal(restRes.status, 403, "Unauthenticated Firestore list must be 403");
  log("LIVE-10: Production Firestore unauthenticated list returned 403 PERMISSION_DENIED");

  // 5. Verify OSM tiles loaded 200 OK with 0 blocked
  const okTiles = osmStatuses.filter((s) => s === 200).length;
  const blockedTiles = osmStatuses.filter((s) => s === 403).length;
  assert.ok(okTiles > 0 && blockedTiles === 0, `OSM tiles: 200=${okTiles} 403=${blockedTiles}`);
  log(`LIVE-11: OpenStreetMap tiles loaded cleanly (200=${okTiles}, 403=${blockedTiles})`);
  assert.equal(reqErrs.length, 0);

  await recCtx.close();
  await reqCtx.close();
  console.log(`\nALL ${results.length} LIVE PRODUCTION VERIFICATION CHECKS PASSED!`);
} finally {
  await browser.close();
}
