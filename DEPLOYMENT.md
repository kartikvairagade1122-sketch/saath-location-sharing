# SAATH — Zero-Budget Deployment Guide (`DEPLOYMENT.md`)

SAATH is designed to deploy at **₹0** on the **Firebase Spark (Free) Plan** with **zero billing account or credit card required**.

---

## Step 1: Create a Free Firebase Spark Project
1. Go to [Firebase Console](https://console.firebase.google.com/) and click **Create a project**.
2. Enter a project name (e.g., `saath-location-sharing`).
3. Keep Google Analytics optional (or disabled) and stay on the **Spark (Free)** plan. **Do not upgrade to Blaze.**

## Step 2: Enable Anonymous Authentication
1. In the Firebase Console left sidebar, open **Build → Authentication**.
2. Click **Get started**.
3. Under **Sign-in providers**, click **Anonymous**, toggle **Enable**, and click **Save**.

## Step 3: Create Cloud Firestore Database
1. Open **Build → Firestore Database** and click **Create database**.
2. Choose **Start in production mode** (we will deploy our tested `firestore.rules`).
3. Select a nearby region (for India, `asia-south1 (Mumbai)` is ideal) and click **Enable**.

## Step 4: Register Web App & Update `firebase-config.js`
1. Open **Project Settings** (gear icon) → **General** → **Your apps** → click the Web icon (`</>`).
2. Register app nickname `saath-web` (also check **Set up Firebase Hosting** if prompted).
3. Copy the `firebaseConfig` object into `assets/js/firebase-config.js` (replacing the `REPLACE_WITH_YOUR_...` placeholders).
   > **Note:** Firebase Web Config is public client configuration, not a secret. Never paste service account JSON keys into frontend code.

## Step 5: Connect Local Codebase & Deploy via Firebase CLI
Run these commands in the project root (`c:/xampp/htdocs/MAP`):

```bash
# 1. Authenticate Firebase CLI in your browser
npx --yes firebase-tools login

# 2. Link this folder to your Firebase project
npx --yes firebase-tools use --add
# Select your project and give alias: default

# 3. Deploy Firestore rules, indexes, and static Hosting
npx --yes firebase-tools deploy --only firestore,hosting
```
*(If using PowerShell and `npx` prompts execution policy issues, run `npx.cmd` instead of `npx`.)*

## Step 6: Post-Deployment Verification Checklist
1. Open the public `https://<your-project-id>.web.app` URL printed by Firebase CLI.
2. Open `dashboard.html` and confirm the top-right badge shows **Secured** (not *Not Configured* or *Auth Error*).
3. Generate a One-Time request link and open it on a real smartphone over mobile data / Wi-Fi.
4. Confirm the browser prompts for location permission, shares real GPS coordinates, and displays the marker on the dashboard map.
5. Verify **Stop Sharing** and **Delete** cleanup work as expected.
