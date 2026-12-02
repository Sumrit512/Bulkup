# 🛒 CartPool (BulkUp Monorepo)

A hyperlocal cart-pooling & delivery fee-splitting mobile application built for **Blinkit**, **Zepto**, and **Zomato**.

Allows nearby neighbors within **10 meters to 1 kilometer** to broadcast that they are ordering, combine their cart values to hit free-delivery thresholds, and split packaging/delivery charges.

---

## 🚀 Key Features Built

- **Hyperlocal Order Pings**:
  - Broadcast an order intention for **Blinkit**, **Zepto**, or **Zomato**.
  - Specify cart shortage amount (e.g. *"Short of ₹85 for free delivery"*), current cart total, and notes/landmarks.
  - Active time window with countdown.

- **Geographical Radar & Range Slider (10m to 1000m)**:
  - Dynamic search radius slider from **10 meters to 1 kilometer**.
  - Quick presets: `25m`, `50m`, `100m`, `250m`, `500m`, `1 km`.
  - Precise distance calculations relative to user location.

- **100% Free Maps & Vibey Visuals**:
  - **Animated Cyber Radar Scanner**: Minimalist, pulsing concentric rings displaying nearby cart-poolers as glowing platform blips.
  - **Free OpenStreetMap (OSM) Integration**: Zero API keys or Google Maps billing required! Real-time radius circles and interactive pins.

- **Pair Matching System**:
  - **Manual Matching**: Browse nearby carts, see their exact distance in meters, and send a customized pair request.
  - **Auto-Matching Toggle**: Prepared state and architecture for automated pair alerts.

- **Monorepo Architecture (Clean & Lightweight)**:
  - Designed for minimal app bundle size (~500 kB web bundle, clean native footprint).
  - Ready for future expansion (e.g. web admin panel or chat service).
  - Shared TypeScript types package across server and client.

- **Database & Backend**:
  - **MongoDB with 2dsphere Geospatial Indexing**: Free tier (MongoDB Atlas M0) compatible with zero billing.
  - **Instant In-Memory Fallback**: Runs out-of-the-box with Haversine spherical math even if MongoDB is not locally running!

---

## 📁 Monorepo Structure

```
bulkup/
├── packages/
│   └── shared/                 # Shared TypeScript models, types, constants
│       ├── src/index.ts        # Ping, PairRequest, Platform, Chat types
│       └── dist/               # Compiled definitions
├── apps/
│   ├── mobile/                 # React Native (Expo SDK 52)
│   │   ├── App.tsx             # Root app & provider setup
│   │   ├── src/
│   │   │   ├── components/     # RadarScanner, RadiusSlider, PlatformChips, PingCard, FreeMapView, Modals
│   │   │   ├── context/        # LocationContext (GPS), PingsContext (Store)
│   │   │   ├── screens/        # HomeScreen, MyPingsScreen
│   │   │   ├── services/       # api.ts
│   │   │   └── theme/          # Vibey minimalist dark color tokens
│   │   └── app.json
│   └── server/                 # Node.js + Express + TypeScript
│       ├── src/
│       │   ├── config/         # MongoDB connection & fallback
│       │   ├── models/         # Ping (2dsphere), PairRequest, ChatMessage
│       │   ├── routes/         # pingRoutes, pairRoutes
│       │   ├── services/       # Geospatial queries & pair operations
│       │   └── index.ts        # Express server entry point
│       └── .env.example
└── package.json                # Root npm workspaces
```

---

## 🛠️ Quick Start (Local Development)

### 1. Install & Build Shared Package
```bash
npm install
npm run build:shared
```

### 2. Configure Local Environment (Optional)
Copy `apps/server/.env.example` to `apps/server/.env` and add your MongoDB Atlas **dev** URI (e.g. ending in `/bulkup_dev` to stay separate from production `/bulkup_prod`).
If you leave `MONGODB_URI` unset, the backend automatically runs in **In-Memory Geospatial Fallback** mode with full functionality.

### 3. Start Backend Server
```bash
npm run dev:server
```
Backend starts on `http://localhost:5000` (health check: `/api/health`).

### 4. Start React Native Mobile App
```bash
# To test in Expo Go / Android / iOS:
npm run dev:mobile

# Or to test in browser:
npm run dev:web
```

---

## ☁️ Cloud Deployment (GitHub + Render + MongoDB Atlas Free Tiers)

This repo includes [`render.yaml`](./render.yaml) and [`apps/mobile/eas.json`](./apps/mobile/eas.json) for automated cloud deployment:

1. **MongoDB Atlas (Free M0 Cluster):**
   - Create a free cluster on MongoDB Atlas and allow `0.0.0.0/0` in **Network Access** (so teammates and Render's dynamic IPs can connect).
   - Use two database names on the same free cluster: `/bulkup_dev` locally and `/bulkup_prod` on Render.
2. **Deploy Backend on Render:**
   - Push this repo to GitHub.
   - In Render Dashboard, choose **New + -> Blueprint** and select your GitHub repository (`render.yaml` is detected automatically).
   - When prompted for `MONGODB_URI`, paste your Atlas `/bulkup_prod` connection string.
   - Every push/merge to `main` automatically rebuilds `@bulkup/shared` + `apps/server` and redeploys.
3. **Point Mobile App to Cloud Backend:**
   - Copy `apps/mobile/.env.example` to `apps/mobile/.env` and set `EXPO_PUBLIC_API_URL` to your Render URL (`https://<your-service>.onrender.com`), or update the URL in [`apps/mobile/eas.json`](./apps/mobile/eas.json) and build an Android APK via `eas build --platform android --profile preview`.

---

## ⚡ Instant Demo Testing
In the mobile app, tap **Generate Demo Pings** on the empty home screen (or open the bottom-left **Settings** icon -> **Seed 6 Test Carts Nearby**) to inject 6 nearby test orders (45m–750m across Blinkit, Zepto, and Zomato), test manual or **Auto-Match** pairing, and open live chats!
