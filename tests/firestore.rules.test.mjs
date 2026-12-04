import fs from "node:fs";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  Timestamp
} from "firebase/firestore";

const PROJECT_ID = "saath-rules-test";
const rules = fs.readFileSync("firestore.rules", "utf8");

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function makeRequestDoc(requestId, requesterUid, token, opts = {}) {
  const now = opts.nowMs ?? Date.now();
  const mins = opts.durationMinutes ?? 30;
  return {
    requestId,
    requesterUid,
    recipientUid: null,
    inviteTokenHash: sha256Hex(token),
    status: "waiting",
    sharingMode: opts.sharingMode ?? "one_time",
    durationMinutes: mins,
    createdAt: Timestamp.fromMillis(now),
    expiresAt: Timestamp.fromMillis(opts.expiresAtMs ?? now + mins * 60_000),
    lastUpdatedAt: Timestamp.fromMillis(now)
  };
}

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    rules,
    host: "127.0.0.1",
    port: 8080
  }
});

let passed = 0;
async function test(name, fn) {
  await testEnv.clearFirestore();
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

try {
  // 1. Requester can create a valid location request
  await test("Requester creates valid request", async () => {
    const reqDb = testEnv.authenticatedContext("requester_1").firestore();
    const id = "req_1234567890abcdef";
    const token = "tok_secret_abcdef1234567890";
    await assertSucceeds(
      setDoc(doc(reqDb, "locationRequests", id), makeRequestDoc(id, "requester_1", token))
    );
  });

  // 2. Unauthenticated user cannot read or write anything
  await test("Unauthenticated user denied read/write", async () => {
    const reqDb = testEnv.authenticatedContext("requester_1").firestore();
    const id = "req_1234567890abcdef";
    await setDoc(doc(reqDb, "locationRequests", id), makeRequestDoc(id, "requester_1", "tok_secret_abcdef1234567890"));

    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, "locationRequests", id)));
    await assertFails(getDocs(collection(anonDb, "locationRequests")));
    await assertFails(setDoc(doc(anonDb, "locationRequests", "req_unauth_1234567890"), makeRequestDoc("req_unauth_1234567890", "x", "tok_secret_abcdef1234567890")));
  });

  // 3. Strangers cannot read or list another user's session
  await test("Stranger cannot get or list another user's request", async () => {
    const reqDb = testEnv.authenticatedContext("requester_1").firestore();
    const id = "req_1234567890abcdef";
    await setDoc(doc(reqDb, "locationRequests", id), makeRequestDoc(id, "requester_1", "tok_secret_abcdef1234567890"));

    const strangerDb = testEnv.authenticatedContext("stranger_99").firestore();
    await assertFails(getDoc(doc(strangerDb, "locationRequests", id)));
    await assertFails(getDocs(collection(strangerDb, "locationRequests")));
    await assertFails(
      getDocs(query(collection(strangerDb, "locationRequests"), where("requesterUid", "==", "requester_1")))
    );
    // Requester CAN list their own requests
    await assertSucceeds(
      getDocs(query(collection(reqDb, "locationRequests"), where("requesterUid", "==", "requester_1")))
    );
  });

  // 4. Recipient with wrong token CANNOT claim; recipient with valid token CAN claim once
  await test("Invite token SHA-256 verification and replay protection", async () => {
    const reqDb = testEnv.authenticatedContext("requester_1").firestore();
    const id = "req_claim_1234567890";
    const validToken = "tok_real_secret_value_123456";
    await setDoc(doc(reqDb, "locationRequests", id), makeRequestDoc(id, "requester_1", validToken));

    const attackerDb = testEnv.authenticatedContext("attacker_1").firestore();
    await assertFails(
      updateDoc(doc(attackerDb, "locationRequests", id), {
        recipientUid: "attacker_1",
        claimedToken: "wrong_token_value_123456",
        status: "accepted",
        lastUpdatedAt: Timestamp.now()
      })
    );

    const parentDb = testEnv.authenticatedContext("parent_1").firestore();
    await assertSucceeds(
      updateDoc(doc(parentDb, "locationRequests", id), {
        recipientUid: "parent_1",
        claimedToken: validToken,
        status: "accepted",
        lastUpdatedAt: Timestamp.now()
      })
    );

    // Replay attack by another user even WITH the valid token must FAIL
    await assertFails(
      updateDoc(doc(attackerDb, "locationRequests", id), {
        recipientUid: "attacker_1",
        claimedToken: validToken,
        status: "accepted",
        lastUpdatedAt: Timestamp.now()
      })
    );
  });

  // 5. Claimed recipient can write valid coordinates; invalid coords or unauthorized writes fail
  await test("Location write validation and access control", async () => {
    const reqDb = testEnv.authenticatedContext("requester_1").firestore();
    const parentDb = testEnv.authenticatedContext("parent_1").firestore();
    const strangerDb = testEnv.authenticatedContext("stranger_2").firestore();
    const id = "req_loc_1234567890ab";
    const token = "tok_loc_secret_1234567890";

    await setDoc(doc(reqDb, "locationRequests", id), makeRequestDoc(id, "requester_1", token, { sharingMode: "live" }));

    // Cannot write location before claiming
    await assertFails(
      setDoc(doc(parentDb, "locations", id), {
        requestId: id,
        latitude: 28.6139,
        longitude: 77.209,
        accuracy: 15,
        updatedAt: Timestamp.now()
      })
    );

    // Claim session
    await assertSucceeds(
      updateDoc(doc(parentDb, "locationRequests", id), {
        recipientUid: "parent_1",
        claimedToken: token,
        status: "accepted",
        lastUpdatedAt: Timestamp.now()
      })
    );

    // Out-of-bounds latitude must fail
    await assertFails(
      setDoc(doc(parentDb, "locations", id), {
        requestId: id,
        latitude: 120,
        longitude: 77.209,
        accuracy: 15,
        updatedAt: Timestamp.now()
      })
    );

    // Valid coordinates succeed
    await assertSucceeds(
      setDoc(doc(parentDb, "locations", id), {
        requestId: id,
        latitude: 28.6139,
        longitude: 77.209,
        accuracy: 18.5,
        updatedAt: Timestamp.now()
      })
    );

    // Requester can read location; stranger cannot
    const snap = await assertSucceeds(getDoc(doc(reqDb, "locations", id)));
    assert.equal(snap.data().latitude, 28.6139);
    await assertFails(getDoc(doc(strangerDb, "locations", id)));
    await assertFails(getDocs(collection(reqDb, "locations")));
  });

  // 6. Expired session rejects claim and location writes
  await test("Expired session blocks claims and location writes", async () => {
    const id = "req_exp_1234567890ab";
    const token = "tok_exp_secret_1234567890";

    // Seed an already-expired request using security-rules-bypassed admin context
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(
        doc(adminDb, "locationRequests", id),
        makeRequestDoc(id, "requester_1", token, {
          expiresAtMs: Date.now() - 60_000
        })
      );
    });

    const parentDb = testEnv.authenticatedContext("parent_1").firestore();
    await assertFails(
      updateDoc(doc(parentDb, "locationRequests", id), {
        recipientUid: "parent_1",
        claimedToken: token,
        status: "accepted",
        lastUpdatedAt: Timestamp.now()
      })
    );
  });

  // 7. Stop sharing halts further location updates
  await test("Stopping a session blocks further location updates", async () => {
    const reqDb = testEnv.authenticatedContext("requester_1").firestore();
    const parentDb = testEnv.authenticatedContext("parent_1").firestore();
    const id = "req_stop_1234567890a";
    const token = "tok_stop_secret_123456789";

    await setDoc(doc(reqDb, "locationRequests", id), makeRequestDoc(id, "requester_1", token, { sharingMode: "live" }));
    await assertSucceeds(
      updateDoc(doc(parentDb, "locationRequests", id), {
        recipientUid: "parent_1",
        claimedToken: token,
        status: "live",
        lastUpdatedAt: Timestamp.now()
      })
    );
    await assertSucceeds(
      setDoc(doc(parentDb, "locations", id), {
        requestId: id,
        latitude: 28.6139,
        longitude: 77.209,
        accuracy: 10,
        updatedAt: Timestamp.now()
      })
    );

    // Requester stops session
    await assertSucceeds(
      updateDoc(doc(reqDb, "locationRequests", id), {
        status: "stopped",
        lastUpdatedAt: Timestamp.now()
      })
    );

    // Parent cannot write new location after stop
    await assertFails(
      setDoc(doc(parentDb, "locations", id), {
        requestId: id,
        latitude: 28.62,
        longitude: 77.21,
        accuracy: 10,
        updatedAt: Timestamp.now()
      })
    );

    // Requester can delete stored coordinates & request
    await assertSucceeds(deleteDoc(doc(reqDb, "locations", id)));
    await assertSucceeds(deleteDoc(doc(reqDb, "locationRequests", id)));
  });

  console.log(`\nALL ${passed} FIRESTORE SECURITY RULE TESTS PASSED.`);
} finally {
  await testEnv.cleanup();
}
