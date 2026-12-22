# Agentic FacilityOps AI Platform

AI-Powered Building Operations & Facility Intelligence System built from [`preethis-code/facilityops-ai-platform`](https://github.com/preethis-code/facilityops-ai-platform.git) and enhanced according to the **Agentic FacilityOps AI PDF Blueprint** and reference dashboard screens — with a **real-time database that works on any device** (phones, tablets, laptops, desktops) **with or without a backend server**.

## Key Features

- **Works on Every Device (GitHub Pages + PWA + Local/Cloud SQLite)**:
  - **GitHub Pages (Zero Backend)**: Auto-deploys via [`.github/workflows/pages.yml`](.github/workflows/pages.yml). Boots instantaneously in **Real-Time Browser DB** mode on phones, tablets, and computers with zero 404 errors, live telemetry ticks, cross-tab `BroadcastChannel` sync, and full offline PWA support (`manifest.json` + `sw.js`).
  - **LAN / Shared SQLite Server (`server.py`)**: Binds to `0.0.0.0:$PORT` with SQLite WAL + Server-Sent Events (`/api/stream`), letting all devices on the same Wi-Fi (or across the internet when deployed on Render/Railway) share one live database.
  - **Optional Remote Sync from GitHub Pages**: Pass `?api=https://your-server.onrender.com` or enter the server URL inside **Settings → Cross-Device Backend Sync**.
- **Exact Relational Database Schema (PDF Section 9)**:
  - Core tables: `FACILITIES`, `ASSETS`, `MAINTENANCE_RECORDS`, `ENERGY_USAGE`, `OCCUPANCY_RECORDS`, `SECURITY_EVENTS`, `COST_REPORTS`, `ALERTS`
  - Extended tables: `RECOMMENDATIONS`, `SCHEDULES`, `AGENT_LOGS`, `AGENT_CONFIG`, `INTEGRATIONS`, `SETTINGS`, `USERS`
- **All 5 Autonomous AI Agent Consoles**: Energy, Maintenance, Occupancy, Security, and Cost Optimization.
- **Live Database Explorer, Scenario Engine & Local AI Assistant** (no external API keys required).

## Access From Other Devices via GitHub

### Option A: GitHub Pages (Recommended — Free, Any Device Anywhere)
1. Push this project folder to your GitHub repository (`.gitignore` automatically excludes `repo/`, `*.db`, `__pycache__/`):
   ```bash
   git init
   git add .
   git commit -m "Deploy Agentic FacilityOps AI Platform"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. On GitHub, open **Settings → Pages → Source** and select **GitHub Actions**.
3. Wait ~30 seconds for the **Deploy to GitHub Pages** workflow to finish.
4. Open `https://<your-username>.github.io/<your-repo>/` on any phone, tablet, or laptop!
   - You can also tap **Install / Add to Home Screen** to use it offline as a PWA.

### Option B: Shared Live SQLite Server on Same Wi-Fi / LAN
Double-click **`START_SERVER.bat`**, or run:
```powershell
python server.py
```
It prints both URLs:
- On this PC: `http://localhost:8000/dashboard.html`
- On other devices (same Wi-Fi): `http://<your-lan-ip>:8000/dashboard.html`

### Option C: Shared Live SQLite Server Over the Internet (Render / Railway)
1. Connect your GitHub repo to [Render](https://render.com) (detects `render.yaml`) or Railway (detects `Procfile`).
2. Copy the deployed URL (e.g. `https://facilityops-ai-platform.onrender.com`).
3. Open your GitHub Pages site with `?api=https://facilityops-ai-platform.onrender.com` — or paste it in **Settings → Cross-Device Backend Sync** — so every device shares one live SQLite database.

### Demo Login
- **Email**: `arjun.mehta@facilityops.ai`
- **Password**: `admin123`
- (Or click **Open Dashboard** / **Continue as Arjun Mehta** for instant access.)
