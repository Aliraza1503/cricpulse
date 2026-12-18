# CricPulse — Live Cricket Match Momentum & Win-Probability Engine

A production-grade, full-stack live cricket analytics war-room featuring broadcast-style animations, real-time ball-by-ball Socket.IO streaming, Redis Pub/Sub (with automatic in-memory fallback), SQLite persistence, a Python FastAPI + scikit-learn win-probability inference microservice, and an interactive **"What-If" Scenario Simulator**.

---

## System Architecture

```mermaid
flowchart LR
    Engine["Match Playback & Simulation Engine<br/>(2 T20 Ball-by-Ball Scripts)"] -->|"Publish Delivery Event"| Broker["Redis Pub/Sub<br/>(Auto In-Memory Fallback)"]
    Broker -->|"Broadcast ball_update / match_state"| Gateway["Node.js + Express + Socket.IO<br/>Real-Time Gateway (:4000)"]
    Gateway <-->|"POST /predict & /predict-batch"| ML["Python FastAPI + scikit-learn<br/>Win-Probability Microservice (:8000)"]
    Gateway <-->|"Persist Events & Saved What-Ifs"| DB[("SQLite<br/>(sql.js / cricpulse.db)")]
    Gateway <-->|"WebSockets + REST"| UI["React + Vite + TS + Tailwind<br/>Framer Motion + Recharts (:5173)"]
```

### Monorepo Structure

```text
cricpulse/
├── client/                  # React + Vite + TypeScript + Tailwind + Framer Motion + Recharts
│   ├── src/
│   │   ├── components/
│   │   │   ├── TopMatchHeader.tsx     # Broadcast ticker, event overlays, ball strip
│   │   │   ├── PlaybackBar.tsx        # Play/Pause, 1x/2x/5x speed, Next Over, Timeline scrubber
│   │   │   ├── WinProbTugBar.tsx      # Tug-of-war bar, 2-over momentum, pressure index, ML drivers
│   │   │   ├── WinProbChart.tsx       # Real-time win prob curve + wicket markers + Ghost line
│   │   │   ├── MomentumWormChart.tsx  # Dual-team cumulative worm + runs-per-over bar chart
│   │   │   ├── CommentaryFeed.tsx     # Auto-updating feed with probability swing pills
│   │   │   └── WhatIfSimulator.tsx    # Next-ball & over simulator + saved scenarios
│   │   └── types/match.ts
│   ├── Dockerfile
│   └── nginx.conf
├── server/                  # Node.js + Express + Socket.IO + Redis Pub/Sub + SQLite
│   ├── src/
│   │   ├── index.js                   # Express REST & Socket.IO server
│   │   ├── matchEngine.js             # Playback loop, timeline scrubbing, What-If branching
│   │   ├── matches/matchScripts.js    # Complete T20 thrillers (Last-Over Chase & Collapse)
│   │   ├── mlClient.js                # Low-latency ML HTTP client + fallback estimator
│   │   ├── redisPubSub.js             # ioredis Pub/Sub with automatic in-memory fallback
│   │   └── db.js                      # SQLite persistence (match_events & whatif_simulations)
│   └── Dockerfile
├── ml-service/              # Python FastAPI + scikit-learn + numpy + pandas
│   ├── train_model.py                 # Synthetic T20 generator + LogisticRegression & DecisionTree
│   ├── app.py                         # FastAPI /predict, /predict-batch, /health
│   ├── requirements.txt
│   └── Dockerfile
└── docker-compose.yml
```

---

## Quick Start

### Option 1: Docker Compose (Single Command)

```bash
docker compose up --build
```

Then open **http://localhost:5173** in your browser.
- Frontend: `http://localhost:5173`
- Node Gateway: `http://localhost:4000/api/health`
- FastAPI ML Docs: `http://localhost:8000/docs`

### Option 2: Local Development (Without Docker)

> **Note:** Redis is optional locally — if Redis is not running on `127.0.0.1:6379`, the Node gateway automatically switches to its in-memory Pub/Sub broker so the app boots cleanly.

1. **Start the Python ML Microservice (`:8000`)**
   ```bash
   cd ml-service
   python -m venv .venv
   # Windows PowerShell: .\.venv\Scripts\Activate.ps1
   # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   python train_model.py
   uvicorn app:app --host 0.0.0.0 --port 8000
   ```

2. **Start the Node.js WebSocket Gateway (`:4000`)**
   ```bash
   cd server
   npm install
   npm start
   ```

3. **Start the React Vite Frontend (`:5173`)**
   ```bash
   cd client
   npm install
   npm run dev
   ```

Open **http://localhost:5173**.

### Option 3: Connect Live Real-World Matches (CricketData.org API)

CricPulse ships with two offline simulated T20 thrillers, and also supports **every live real-world match** (`Test`, `ODI`, `T20`) via **CricketData.org (CricAPI v1)**:

1. Get a free API key (no credit card required, 100 hits/day) at [cricketdata.org](https://cricketdata.org/).
2. Either:
   - Click **Connect Live API** in the top-right header of the UI and paste your API key, **or**
   - Set `CRICKET_API_KEY=your_key_here` in `server/.env` (or in `docker-compose.yml`) before starting `server`.
3. Pick any live Test, ODI, or T20 match from the Live Matches browser or match dropdown—CricPulse polls live updates every 15 seconds and streams score changes over Socket.IO.

---

## Production Deployment (Vercel + Render)

Because Vercel is serverless and cannot host long-lived **Socket.IO WebSocket** connections or a persistent **FastAPI + scikit-learn** process, deploy using the production split below:

1. **Push this repo to GitHub** (`.gitignore` already excludes `.venv/`, `node_modules/`, `.env`, `dist/`, and local SQLite/key files).
2. **Deploy Backend (`server` + `ml-service`) to Render (or Railway):**
   - In Render, click **New → Blueprint** and connect your GitHub repo—Render reads [render.yaml](render.yaml) and provisions both `cricpulse-ml` and `cricpulse-server`.
   - Note: if using Render's `property: hostport`, set `ML_SERVICE_URL` on `cricpulse-server` to `https://<your-cricpulse-ml>.onrender.com` (or `http://<hostport>` on private networking).
   - Add `CRICKET_API_KEY` (optional) and set `CORS_ORIGIN` to your Vercel URL (e.g. `https://cricpulse.vercel.app`).
   - *(Optional)* Add an **Upstash Redis** URL as `REDIS_URL` for multi-instance Pub/Sub.
3. **Deploy Frontend (`client/`) to Vercel:**
   - Import the same GitHub repo in **Vercel**.
   - Set **Root Directory** to **`client`** (Vercel automatically picks up [client/vercel.json](client/vercel.json) and Vite build settings).
   - Add Environment Variables in Vercel:
     - `VITE_API_URL` = `https://<your-cricpulse-server>.onrender.com`
     - `VITE_WS_URL` = `https://<your-cricpulse-server>.onrender.com`
   - Click **Deploy**.

---

## ML Model Design & Latency Notes

### Features (`10` Match State Signals)
- `innings` (`1` or `2`), `runs_scored`, `wickets_lost`, `balls_bowled`, `target`
- `runs_last_12_balls`, `wickets_last_12_balls` (2-over rolling momentum window)
- `crr` (Current Run Rate), `rrr` (Required Run Rate), `run_rate_diff` (`crr - rrr`)

### Training Approach (`train_model.py`)
- Generates `1,600` complete synthetic T20 matches (`~160,000+` sampled ball states) modeling phase-specific scoring and wicket distributions across Powerplay (overs 1–6), Middle (overs 7–15), and Death (overs 16–20), including chase-pressure escalation.
- Trains a `StandardScaler + LogisticRegression` pipeline as the primary calibrated probability estimator alongside a `DecisionTreeClassifier` benchmark, saving both and validation metrics (`accuracy`, `roc_auc`, `brier`) into `model.pkl`.
- If `model.pkl` is absent at startup, `app.py` automatically runs `train_and_save_model()` during FastAPI lifespan initialization.

### Latency Trade-Offs
- **Batch Pre-Scoring (`/predict-batch`):** Scoring all `120` deliveries of a match in a single vectorized Pandas/scikit-learn batch takes `< 20 ms`, enabling instant **timeline scrubbing**, **Next Over** jumps, and multi-ball **What-If Ghost Projections** with zero UI lag.
- **Single-Ball Inference (`/predict`):** Sub-`5 ms` per delivery with domain-exact terminal rules (`runs >= target -> 100%`, `balls_bowled == 120` or `wickets == 10`).
- **Graceful Degradation:** If the FastAPI service is restarting, `mlClient.js` transparently falls back to a deterministic logistic estimator and re-syncs automatically once `/health` recovers.
