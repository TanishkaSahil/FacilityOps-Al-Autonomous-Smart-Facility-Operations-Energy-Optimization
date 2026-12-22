#!/usr/bin/env python3
"""
FacilityOps AI Platform — Zero-Dependency Real-Time Local Backend
Uses Python standard library only (http.server + sqlite3 + threading + SSE).
Serves static frontend files + full REST CRUD + live Server-Sent Events stream.
"""

from __future__ import annotations

import csv
import datetime as dt
import hashlib
import io
import json
import mimetypes
import os
import queue
import random
import re
import socket
import sqlite3
import threading
import time
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent
DB_PATH = ROOT_DIR / "facilityops.db"
DEFAULT_HOST = os.environ.get("HOST", "0.0.0.0")
DEFAULT_PORT = int(os.environ.get("PORT", "8000"))

DB_LOCK = threading.RLock()
SUBSCRIBERS_LOCK = threading.Lock()
SUBSCRIBERS: list[queue.Queue[str]] = []

STREAM_STATE = {
    "enabled": True,
    "interval_sec": 6,
    "tick_count": 0,
    "last_tick": None,
}

# Exact PDF Page 8 core schema + operational extension tables
TABLE_META: dict[str, dict[str, Any]] = {
    "facilities": {
        "pk": "facility_id",
        "facility_col": "facility_id",
        "label": "FACILITIES",
        "core": True,
        "description": "Master registry of managed buildings and campuses.",
        "fks": [],
    },
    "assets": {
        "pk": "asset_id",
        "facility_col": "facility_id",
        "label": "ASSETS",
        "core": True,
        "description": "HVAC units, chillers, pumps, lighting zones, meters, cameras, and access panels.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "maintenance_records": {
        "pk": "maintenance_id",
        "facility_col": None,  # linked through asset_id -> assets.facility_id
        "label": "MAINTENANCE_RECORDS",
        "core": True,
        "description": "Predictive and reactive maintenance logs & work orders.",
        "fks": [{"col": "asset_id", "ref_table": "assets", "ref_col": "asset_id"}],
    },
    "energy_usage": {
        "pk": "energy_id",
        "facility_col": "facility_id",
        "label": "ENERGY_USAGE",
        "core": True,
        "description": "Time-series electricity, water, HVAC load, and efficiency telemetry.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "occupancy_records": {
        "pk": "occupancy_id",
        "facility_col": "facility_id",
        "label": "OCCUPANCY_RECORDS",
        "core": True,
        "description": "Zone-level occupancy counts, capacity, and utilization history.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "security_events": {
        "pk": "event_id",
        "facility_col": "facility_id",
        "label": "SECURITY_EVENTS",
        "core": True,
        "description": "Access control, CCTV anomaly, door sensor, and visitor events.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "cost_reports": {
        "pk": "report_id",
        "facility_col": "facility_id",
        "label": "COST_REPORTS",
        "core": True,
        "description": "Operational expenditures, budgets, savings, and ROI category reports.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "alerts": {
        "pk": "alert_id",
        "facility_col": "facility_id",
        "label": "ALERTS",
        "core": True,
        "description": "Cross-agent alerts, severities, escalations, and notification status.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "recommendations": {
        "pk": "rec_id",
        "facility_col": "facility_id",
        "label": "RECOMMENDATIONS",
        "core": False,
        "description": "AI agent recommendations and one-click apply status.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "schedules": {
        "pk": "schedule_id",
        "facility_col": "facility_id",
        "label": "SCHEDULES",
        "core": False,
        "description": "Automated lighting, HVAC setback, and preventive maintenance schedules.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "agent_logs": {
        "pk": "log_id",
        "facility_col": "facility_id",
        "label": "AGENT_LOGS",
        "core": False,
        "description": "Live OADAV reasoning trace and automated action audit logs.",
        "fks": [{"col": "facility_id", "ref_table": "facilities", "ref_col": "facility_id"}],
    },
    "agent_config": {
        "pk": "agent_key",
        "facility_col": None,
        "label": "AGENT_CONFIG",
        "core": False,
        "description": "Per-agent autonomous configuration, thresholds, and runtime state.",
        "fks": [],
    },
    "integrations": {
        "pk": "integration_id",
        "facility_col": None,
        "label": "INTEGRATIONS",
        "core": False,
        "description": "Connected BMS, IoT meters, CCTV, Email, SMS, Teams, and Slack channels.",
        "fks": [],
    },
}

SAFE_IDENT_RE = re.compile(r"^[a-z_][a-z0-9_]*$")


def now_iso() -> str:
    return dt.datetime.now().replace(microsecond=0).isoformat()


def hash_password(password: str, salt: str = "facilityops_local_salt_v1") -> str:
    return hashlib.sha256(f"{salt}:{password}".encode("utf-8")).hexdigest()


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=15, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return {k: row[k] for k in row.keys()}


def publish_event(event_type: str, payload: dict[str, Any]) -> None:
    envelope = json.dumps(
        {
            "type": event_type,
            "timestamp": now_iso(),
            "payload": payload,
        },
        default=str,
    )
    msg = f"event: {event_type}\ndata: {envelope}\n\n"
    dead: list[queue.Queue[str]] = []
    with SUBSCRIBERS_LOCK:
        for q in SUBSCRIBERS:
            try:
                q.put_nowait(msg)
            except queue.Full:
                dead.append(q)
        for q in dead:
            if q in SUBSCRIBERS:
                SUBSCRIBERS.remove(q)


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS facilities (
            facility_id     INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_name   TEXT NOT NULL,
            facility_type   TEXT NOT NULL,
            location        TEXT NOT NULL,
            area_sqft       INTEGER DEFAULT 125000,
            floors          INTEGER DEFAULT 6,
            created_at      TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS assets (
            asset_id        INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id     INTEGER NOT NULL,
            asset_name      TEXT NOT NULL,
            asset_type      TEXT NOT NULL,
            zone            TEXT DEFAULT 'Main Block',
            status          TEXT NOT NULL DEFAULT 'Healthy',
            health_score    INTEGER DEFAULT 92,
            temperature_c   REAL DEFAULT 22.5,
            vibration_mms   REAL DEFAULT 1.2,
            last_inspected  TEXT,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS maintenance_records (
            maintenance_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            asset_id         INTEGER NOT NULL,
            work_order_code  TEXT,
            issue_type       TEXT NOT NULL,
            priority         TEXT DEFAULT 'Medium',
            assigned_team    TEXT DEFAULT 'Tech Team Alpha',
            estimated_cost   REAL DEFAULT 12000,
            maintenance_date TEXT NOT NULL,
            status           TEXT NOT NULL DEFAULT 'Scheduled',
            FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS energy_usage (
            energy_id          INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id        INTEGER NOT NULL,
            timestamp          TEXT NOT NULL,
            electricity_usage  REAL NOT NULL,
            water_usage        REAL NOT NULL,
            hvac_load          REAL DEFAULT 45,
            lighting_load      REAL DEFAULT 28,
            equipment_load     REAL DEFAULT 18,
            efficiency_score   REAL DEFAULT 82,
            cost_saved         REAL DEFAULT 0,
            carbon_kg          REAL DEFAULT 0,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS occupancy_records (
            occupancy_id     INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id      INTEGER NOT NULL,
            zone             TEXT NOT NULL,
            occupancy_count  INTEGER NOT NULL,
            capacity         INTEGER DEFAULT 100,
            timestamp        TEXT NOT NULL,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS security_events (
            event_id         INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id      INTEGER NOT NULL,
            event_type       TEXT NOT NULL,
            severity         TEXT NOT NULL DEFAULT 'Low',
            location         TEXT DEFAULT 'Main Gate',
            status           TEXT DEFAULT 'Open',
            timestamp        TEXT NOT NULL,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS cost_reports (
            report_id        INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id      INTEGER NOT NULL,
            category         TEXT NOT NULL,
            amount           REAL NOT NULL,
            budget           REAL DEFAULT 0,
            savings          REAL DEFAULT 0,
            vendor           TEXT DEFAULT 'Internal Ops',
            report_date      TEXT NOT NULL,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS alerts (
            alert_id         INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id      INTEGER NOT NULL,
            alert_type       TEXT NOT NULL,
            source_agent     TEXT DEFAULT 'System',
            message          TEXT NOT NULL,
            severity         TEXT NOT NULL DEFAULT 'Medium',
            status           TEXT DEFAULT 'Active',
            channel_log      TEXT DEFAULT 'Dashboard',
            created_at       TEXT NOT NULL,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS recommendations (
            rec_id           INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id      INTEGER NOT NULL,
            agent_key        TEXT NOT NULL,
            title            TEXT NOT NULL,
            description      TEXT NOT NULL,
            impact_label     TEXT NOT NULL,
            savings_inr      REAL DEFAULT 0,
            savings_kwh      REAL DEFAULT 0,
            priority         TEXT DEFAULT 'Medium',
            status           TEXT DEFAULT 'Pending',
            created_at       TEXT NOT NULL,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS schedules (
            schedule_id      INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id      INTEGER NOT NULL,
            name             TEXT NOT NULL,
            agent_key        TEXT NOT NULL,
            target_zone      TEXT NOT NULL,
            cadence          TEXT NOT NULL,
            window_time      TEXT NOT NULL,
            enabled          INTEGER DEFAULT 1,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS agent_logs (
            log_id           INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id      INTEGER NOT NULL,
            agent_key        TEXT NOT NULL,
            stage            TEXT DEFAULT 'Observe',
            message          TEXT NOT NULL,
            level            TEXT DEFAULT 'info',
            created_at       TEXT NOT NULL,
            FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS agent_config (
            agent_key        TEXT PRIMARY KEY,
            display_name     TEXT NOT NULL,
            status           TEXT DEFAULT 'Running',
            auto_execute     INTEGER DEFAULT 1,
            threshold_label  TEXT,
            threshold_value  REAL DEFAULT 85,
            confidence_min   REAL DEFAULT 80,
            poll_interval_s  INTEGER DEFAULT 6,
            updated_at       TEXT
        );

        CREATE TABLE IF NOT EXISTS integrations (
            integration_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            name             TEXT NOT NULL,
            category         TEXT NOT NULL,
            endpoint         TEXT NOT NULL,
            enabled          INTEGER DEFAULT 1,
            status           TEXT DEFAULT 'Connected',
            last_sync        TEXT
        );

        CREATE TABLE IF NOT EXISTS settings (
            setting_key      TEXT PRIMARY KEY,
            setting_value    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            user_id          INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name        TEXT NOT NULL,
            email            TEXT UNIQUE NOT NULL,
            role             TEXT DEFAULT 'Facility Manager',
            password_hash    TEXT NOT NULL,
            created_at       TEXT DEFAULT CURRENT_TIMESTAMP
        );
        """
    )


def seed_database(conn: sqlite3.Connection, force: bool = False) -> None:
    if force:
        tables_drop_order = [
            "maintenance_records",
            "assets",
            "energy_usage",
            "occupancy_records",
            "security_events",
            "cost_reports",
            "alerts",
            "recommendations",
            "schedules",
            "agent_logs",
            "agent_config",
            "integrations",
            "settings",
            "users",
            "facilities",
        ]
        conn.execute("PRAGMA foreign_keys = OFF;")
        for t in tables_drop_order:
            conn.execute(f"DELETE FROM {t};")
            conn.execute("DELETE FROM sqlite_sequence WHERE name=?;", (t,))
        conn.execute("PRAGMA foreign_keys = ON;")

    cur = conn.execute("SELECT COUNT(*) FROM facilities;")
    if cur.fetchone()[0] > 0:
        return

    today = dt.date.today()
    now = dt.datetime.now().replace(microsecond=0)

    # 1. FACILITIES
    facilities_data = [
        ("Head Office", "Corporate Office", "Bengaluru, KA", 185000, 8),
        ("IT Park Campus", "IT Park", "Hyderabad, TS", 420000, 12),
        ("Metro General Hospital", "Hospital", "Mumbai, MH", 310000, 10),
        ("University Tech Wing", "University", "Pune, MH", 240000, 6),
    ]
    conn.executemany(
        "INSERT INTO facilities (facility_name, facility_type, location, area_sqft, floors) VALUES (?, ?, ?, ?, ?);",
        facilities_data,
    )

    # 2. ASSETS (across all 4 facilities)
    asset_templates = [
        # (name, type, zone, status, health, temp, vib)
        ("Chiller-1", "Chiller", "Basement Plant", "Critical", 42, 74.2, 4.8),
        ("Chiller-2", "Chiller", "Basement Plant", "Attention", 73, 62.1, 2.7),
        ("AHU-3", "HVAC System", "Floor 3 East", "Healthy", 91, 22.8, 1.3),
        ("AHU-5", "HVAC System", "Floor 5 West", "Attention", 69, 27.4, 2.9),
        ("AHU-14", "HVAC System", "West Wing Roof", "Attention", 66, 74.0, 4.5),
        ("Pump-2", "Pump", "Cooling Loop B", "Healthy", 84, 48.2, 2.1),
        ("Pump P-07", "Pump", "Utility Room", "Healthy", 88, 43.0, 1.6),
        ("Lighting Zone A", "Lighting Zone", "Floor 1-2", "Healthy", 97, 23.0, 0.0),
        ("Lighting Zone B", "Lighting Zone", "Floor 3-5", "Healthy", 95, 23.2, 0.0),
        ("Lighting Zone C", "Lighting Zone", "Conference Block", "Healthy", 93, 22.9, 0.0),
        ("Smart Meter M1", "Utility Meter", "Main Substation", "Healthy", 99, 28.0, 0.0),
        ("Smart Meter M2", "Utility Meter", "HVAC Sub-panel", "Healthy", 98, 29.1, 0.0),
        ("Water Meter W1", "Utility Meter", "Intake Header", "Healthy", 96, 21.5, 0.0),
        ("CCTV Array Block C", "Security CCTV", "Block C Corridor", "Attention", 74, 34.0, 0.0),
        ("Main Gate Controller", "Access Control", "Main Gate", "Healthy", 99, 24.5, 0.0),
        ("Fire Sensor Grid F1", "Fire Sensor", "Floors 1-4", "Healthy", 100, 22.4, 0.0),
    ]
    asset_rows = []
    for fid in range(1, 5):
        for i, tpl in enumerate(asset_templates):
            jitter = (fid - 1) * 2
            health = max(35, min(100, tpl[4] + (jitter if tpl[3] != "Critical" else 5 - fid)))
            status = "Critical" if health < 55 else ("Attention" if health < 80 else "Healthy")
            if fid == 1:
                status, health = tpl[3], tpl[4]
            asset_rows.append(
                (
                    fid,
                    tpl[0],
                    tpl[1],
                    tpl[2],
                    status,
                    health,
                    round(tpl[5] + random.uniform(-0.8, 0.8), 1),
                    round(tpl[6] + (random.uniform(-0.15, 0.25) if tpl[6] > 0 else 0), 2),
                    (today - dt.timedelta(days=random.randint(2, 24))).isoformat(),
                )
            )
    conn.executemany(
        """INSERT INTO assets
           (facility_id, asset_name, asset_type, zone, status, health_score, temperature_c, vibration_mms, last_inspected)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);""",
        asset_rows,
    )

    # 3. MAINTENANCE_RECORDS (mapped to Head Office & other facilities' assets)
    maint_rows = [
        (3, "WO-2456", "AHU-3 Maintenance", "High", "Tech Team Alpha", 18500, today.isoformat(), "In Progress"),
        (6, "WO-2455", "Pump-2 Inspection", "Medium", "Tech Team Beta", 9200, (today - dt.timedelta(days=1)).isoformat(), "Completed"),
        (1, "WO-2454", "Chiller-1 Service", "Critical", "HVAC Specialists", 42000, (today - dt.timedelta(days=3)).isoformat(), "Completed"),
        (5, "WO-2847", "AHU-14 Bearing & Belt Check", "High", "Tech Team Alpha", 28000, (today + dt.timedelta(days=2)).isoformat(), "Scheduled"),
        (4, "WO-2453", "AHU-5 Filter Replacement", "Medium", "Tech Team Gamma", 6500, (today - dt.timedelta(days=5)).isoformat(), "Completed"),
        (2, "WO-2452", "Chiller-2 Compressor Calibration", "Medium", "HVAC Specialists", 15000, (today - dt.timedelta(days=8)).isoformat(), "Completed"),
        (14, "WO-2451", "CCTV Block C PoE Switch Reset", "High", "Security Ops", 4500, (today - dt.timedelta(days=1)).isoformat(), "Open"),
        # Other facilities
        (17, "WO-3101", "Chiller-1 Vibration Balancing", "High", "Campus Team A", 24000, today.isoformat(), "In Progress"),
        (19, "WO-3102", "AHU-3 Coil Cleaning", "Medium", "Campus Team B", 11000, (today - dt.timedelta(days=2)).isoformat(), "Completed"),
        (33, "WO-4201", "OT Wing Chiller Failover Test", "Critical", "Biomed Facility Team", 35000, today.isoformat(), "Scheduled"),
        (49, "WO-5101", "Main Chiller Valve Replacement", "Medium", "University Maint", 14500, (today - dt.timedelta(days=4)).isoformat(), "Completed"),
    ]
    conn.executemany(
        """INSERT INTO maintenance_records
           (asset_id, work_order_code, issue_type, priority, assigned_team, estimated_cost, maintenance_date, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?);""",
        maint_rows,
    )

    # 4. ENERGY_USAGE (30 days of realistic series per facility)
    energy_rows = []
    facility_scales = {1: 1.0, 2: 2.15, 3: 1.65, 4: 1.2}
    random.seed(42)
    for fid, scale in facility_scales.items():
        for d in range(29, -1, -1):
            ts = (now - dt.timedelta(days=d)).replace(hour=14, minute=0, second=0)
            wave = 1.0 + 0.18 * (0.5 - abs(((29 - d) % 7) - 3) / 6.0)
            trend = 1.0 - (29 - d) * 0.0025 + (0.08 if d in (12, 5, 1) else 0)
            elec = round((1280 + random.uniform(-160, 220)) * scale * wave * trend, 1)
            if fid == 1:
                # Visually crisp rising-optimizing curve similar to reference Energy chart
                curve = [1450, 1780, 1890, 1640, 1380, 1290, 1520, 1980, 2240, 2560,
                         2480, 2310, 2410, 2720, 2890, 2760, 2610, 2790, 3050, 2940,
                         2820, 2910, 3180, 2990, 2740, 2680, 2890, 3120, 3360, 3490]
                elec = float(curve[29 - d])
            water = round((480 + random.uniform(-60, 85)) * scale, 1)
            eff = round(min(96.0, max(72.0, 82.0 + (29 - d) * 0.18 + random.uniform(-1.8, 1.8))), 1)
            saved = round(elec * 0.124 * 8.2, 2)
            carbon = round(elec * 0.41, 1)
            energy_rows.append(
                (fid, ts.isoformat(), elec, water, 45.0, 28.0, 18.0, eff, saved, carbon)
            )
    conn.executemany(
        """INSERT INTO energy_usage
           (facility_id, timestamp, electricity_usage, water_usage, hvac_load, lighting_load, equipment_load, efficiency_score, cost_saved, carbon_kg)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);""",
        energy_rows,
    )

    # 5. OCCUPANCY_RECORDS (zones matching uploaded image!)
    zones = [
        ("Main Office", 78, 120),
        ("Conference Hall", 41, 100),
        ("Open Workspace", 58, 140),
        ("Meeting Rooms", 32, 50),
        ("Break Area", 28, 40),
        ("Parking Areas", 37, 150),
    ]
    occ_rows = []
    for fid in range(1, 5):
        cap_mult = {1: 1.0, 2: 2.0, 3: 1.4, 4: 1.6}[fid]
        for z_name, pct, base_cap in zones:
            cap = int(base_cap * cap_mult)
            adj_pct = pct if fid == 1 else max(18, min(94, pct + random.randint(-12, 14)))
            cnt = int(cap * adj_pct / 100.0)
            occ_rows.append((fid, z_name, cnt, cap, now.isoformat()))
        # Historical points for trend chart
        for d in range(14, 0, -1):
            ts = (now - dt.timedelta(days=d)).replace(hour=11, minute=0, second=0)
            base_val = [48, 62, 68, 56, 52, 64, 74, 78, 66, 58, 62, 71, 69, 65][14 - d]
            count = int(400 * cap_mult * (base_val / 100.0))
            occ_rows.append((fid, "Building Total", count, int(400 * cap_mult), ts.isoformat()))
    conn.executemany(
        """INSERT INTO occupancy_records
           (facility_id, zone, occupancy_count, capacity, timestamp)
           VALUES (?, ?, ?, ?, ?);""",
        occ_rows,
    )

    # 6. SECURITY_EVENTS
    sec_templates = [
        ("Unauthorized access attempt", "High", "Server Room Door B2", "Open"),
        ("Door forced open - Main Gate", "Medium", "Main Gate Entry", "Investigating"),
        ("Camera offline - Block C", "Low", "Block C Corridor", "Open"),
        ("Tailgating detected", "High", "East Lobby Turnstile", "Resolved"),
        ("After-hours badge swipe", "Medium", "R&D Wing Floor 4", "Resolved"),
        ("Visitor pass expired", "Low", "Reception Desk", "Resolved"),
        ("Perimeter motion alert", "Medium", "Loading Dock", "Resolved"),
        ("CCTV lens obstruction", "Low", "Parking Level 2", "Resolved"),
    ]
    sec_rows = []
    for fid in range(1, 5):
        for i, (etype, sev, loc, stat) in enumerate(sec_templates):
            ts = (now - dt.timedelta(minutes=2 + i * 38 if i < 3 else i * 360)).isoformat()
            sec_rows.append((fid, etype, sev, loc, stat, ts))
    conn.executemany(
        """INSERT INTO security_events
           (facility_id, event_type, severity, location, status, timestamp)
           VALUES (?, ?, ?, ?, ?, ?);""",
        sec_rows,
    )

    # 7. COST_REPORTS (PDF Milestone 4 distribution: Energy 38%, Maintenance 25%, Security 18%, Admin 19%)
    cost_categories = [
        ("Energy Costs", 485000, 520000, 125000, "State Grid Utility"),
        ("Maintenance", 318000, 340000, 62000, "HVAC & MEP Partners"),
        ("Security Operations", 229000, 240000, 28000, "ShieldGuard Services"),
        ("Administrative", 242000, 255000, 19000, "Internal Operations"),
    ]
    cost_rows = []
    for fid in range(1, 5):
        scale = {1: 1.0, 2: 1.9, 3: 1.5, 4: 1.1}[fid]
        for cat, amt, bud, sav, vendor in cost_categories:
            cost_rows.append(
                (fid, cat, round(amt * scale), round(bud * scale), round(sav * scale), vendor, today.isoformat())
            )
            # Previous month entry
            cost_rows.append(
                (
                    fid,
                    cat,
                    round(amt * scale * 1.12),
                    round(bud * scale),
                    round(sav * scale * 0.78),
                    vendor,
                    (today - dt.timedelta(days=30)).isoformat(),
                )
            )
    conn.executemany(
        """INSERT INTO cost_reports
           (facility_id, category, amount, budget, savings, vendor, report_date)
           VALUES (?, ?, ?, ?, ?, ?, ?);""",
        cost_rows,
    )

    # 8. ALERTS
    alert_templates = [
        ("Energy Spike", "Energy Agent", "High energy usage in Block B (+14% vs baseline)", "Medium", "Active", "Dashboard, Email", 120),
        ("HVAC Efficiency", "Energy Agent", "Chiller 2 running inefficiently (COP dropped to 3.1)", "Medium", "Active", "Dashboard, Teams", 240),
        ("Lighting Waste", "Energy Agent", "Lighting on in unoccupied area (Floor 3 East)", "Low", "Active", "Dashboard", 360),
        ("Unauthorized Access", "Security Agent", "Unauthorized access attempt at Server Room Door B2", "High", "Active", "Dashboard, SMS, Email", 2),
        ("Door Forced Open", "Security Agent", "Door forced open - Main Gate Entry", "Medium", "Active", "Dashboard, Slack", 15),
        ("Camera Offline", "Security Agent", "Camera offline - Block C Corridor", "Low", "Active", "Dashboard", 38),
        ("Predictive Fault", "Maintenance Agent", "Chiller-1 high vibration detected (4.8 mm/s)", "High", "Active", "Dashboard, Email, Teams", 55),
        ("Occupancy Forecast", "Occupancy Agent", "Main Office nearing peak threshold (78% capacity)", "Low", "Acknowledged", "Dashboard", 180),
    ]
    alert_rows = []
    for fid in range(1, 5):
        for atype, agent, msg, sev, stat, ch, mins_ago in alert_templates:
            ts = (now - dt.timedelta(minutes=mins_ago)).isoformat()
            alert_rows.append((fid, atype, agent, msg, sev, stat, ch, ts))
    conn.executemany(
        """INSERT INTO alerts
           (facility_id, alert_type, source_agent, message, severity, status, channel_log, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?);""",
        alert_rows,
    )

    # 9. RECOMMENDATIONS
    rec_templates = [
        ("energy", "Optimize HVAC runtime", "Shift pre-cooling window by 30 minutes before peak tariff hours.", "Potential savings: ₹48K", 48000, 1420, "High"),
        ("energy", "Dim underused lighting", "Auto-dim Zones B & C by 35% when occupancy falls below 25%.", "Potential savings: ₹18K", 18000, 620, "Medium"),
        ("energy", "Adjust chiller setpoints", "Raise Chiller-2 supply setpoint from 6.5°C to 7.8°C during off-peak.", "Potential savings: ₹32K", 32000, 980, "High"),
        ("occupancy", "Reallocate Meeting Room 2", "Convert underused 12-seat room into two 4-seat focus pods.", "Increase utilization by 20%", 12000, 140, "Medium"),
        ("occupancy", "Adjust desk allocation", "Consolidate Floor 4 west wing teams to power down 1 HVAC zone.", "Free up 15% space", 28000, 410, "High"),
        ("occupancy", "Implement hot-desking", "Apply flexible seating policy on Mondays & Fridays.", "Optimize workspace usage", 16000, 260, "Medium"),
        ("maintenance", "Replace AHU-3 Filter", "Predicted pressure drop exceeds threshold in 5 days.", "Avoid ₹35K downtime", 35000, 210, "High"),
        ("maintenance", "Service Pump-2 Bearings", "Elevated acoustic harmonic signature detected.", "Extend asset life +18%", 24000, 120, "Medium"),
        ("cost", "Renegotiate peak tariff SLA", "Consolidate off-peak demand shifting credits with utility vendor.", "Save ₹1.1L / quarter", 110000, 0, "High"),
        ("cost", "Bundle AMC vendor contracts", "Merge MEP and Chiller AMC contracts across 2 wings.", "Save ₹68K / year", 68000, 0, "Medium"),
    ]
    rec_rows = []
    for fid in range(1, 5):
        for ak, title, desc, label, sinr, skwh, pri in rec_templates:
            rec_rows.append((fid, ak, title, desc, label, sinr, skwh, pri, "Pending", now.isoformat()))
    conn.executemany(
        """INSERT INTO recommendations
           (facility_id, agent_key, title, description, impact_label, savings_inr, savings_kwh, priority, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);""",
        rec_rows,
    )

    # 10. SCHEDULES
    sched_rows = [
        (1, "Evening Lighting Eco-Dim", "energy", "Floor 1-5 Zones", "Mon–Fri", "19:30 – 06:30", 1),
        (1, "Pre-Cool Peak Load Shift", "energy", "Chiller Plant", "Mon–Sat", "06:00 – 08:00", 1),
        (1, "AHU Filter Pressure Check", "maintenance", "All AHUs", "Weekly (Sun)", "08:00 – 10:00", 1),
        (1, "Conference Room Auto-Release", "occupancy", "Meeting Rooms", "Daily", "09:00 – 18:00", 1),
        (1, "Perimeter Door Auto-Lock", "security", "Exterior Gates", "Daily", "21:00 – 06:00", 1),
        (2, "Weekend HVAC Setback", "energy", "Towers A–C", "Sat–Sun", "00:00 – 23:59", 1),
    ]
    conn.executemany(
        """INSERT INTO schedules (facility_id, name, agent_key, target_zone, cadence, window_time, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?);""",
        sched_rows,
    )

    # 11. AGENT_LOGS (OADAV cycle)
    log_rows = [
        (1, "energy", "Observe", "Ingested 1,284 telemetry readings from Smart Meters M1 & M2.", "info", (now - dt.timedelta(minutes=12)).isoformat()),
        (1, "energy", "Analyze", "Detected +14% energy anomaly in Block B during 10 AM–1 PM window.", "warn", (now - dt.timedelta(minutes=9)).isoformat()),
        (1, "maintenance", "Decide", "Flagged Chiller-1 bearing wear signature (Confidence: 94%).", "warn", (now - dt.timedelta(minutes=7)).isoformat()),
        (1, "maintenance", "Act", "Auto-drafted Work Order WO-2456 assigned to Tech Team Alpha.", "action", (now - dt.timedelta(minutes=5)).isoformat()),
        (1, "occupancy", "Verify", "Confirmed Floor 3 East lighting dim saved 18.4 kWh post-adjustment.", "success", (now - dt.timedelta(minutes=3)).isoformat()),
        (1, "security", "Observe", "Unauthorized access attempt logged at Server Room Door B2.", "danger", (now - dt.timedelta(minutes=2)).isoformat()),
        (1, "cost", "Analyze", "Projected quarterly operational cost reduction of 23% (₹2.4L+ MTD).", "success", (now - dt.timedelta(minutes=1)).isoformat()),
    ]
    conn.executemany(
        "INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at) VALUES (?, ?, ?, ?, ?, ?);",
        log_rows,
    )

    # 12. AGENT_CONFIG
    agent_cfg = [
        ("energy", "Energy Agent", "Running", 1, "Anomaly Spike Threshold (%)", 12.0, 85.0, 6, now.isoformat()),
        ("maintenance", "Maintenance Agent", "Running", 1, "Vibration Alert (mm/s)", 3.5, 90.0, 8, now.isoformat()),
        ("occupancy", "Occupancy Agent", "Running", 1, "Overcrowding Capacity (%)", 85.0, 80.0, 10, now.isoformat()),
        ("security", "Security Agent", "Running", 1, "Threat Confidence Min (%)", 92.0, 92.0, 4, now.isoformat()),
        ("cost", "Cost Optimization Agent", "Running", 1, "Budget Variance Alert (%)", 8.0, 88.0, 15, now.isoformat()),
    ]
    conn.executemany(
        """INSERT INTO agent_config
           (agent_key, display_name, status, auto_execute, threshold_label, threshold_value, confidence_min, poll_interval_s, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);""",
        agent_cfg,
    )

    # 13. INTEGRATIONS
    integ_rows = [
        ("Local SQLite Telemetry Bus", "Database", "sqlite://./facilityops.db", 1, "Connected", now.isoformat()),
        ("BACnet / BMS HVAC Bridge", "IoT Sensors", "local://bms-sim:47808", 1, "Connected", now.isoformat()),
        ("Smart Utility Meters (Modbus)", "IoT Sensors", "local://modbus-sim:502", 1, "Connected", now.isoformat()),
        ("CCTV & Access Control Feed", "Security", "local://nvr-sim:554", 1, "Connected", now.isoformat()),
        ("Email Alerts (SMTP)", "Notifications", "smtp://alerts.facilityops.local", 1, "Ready", now.isoformat()),
        ("SMS Escalation Gateway", "Notifications", "sms://gateway.facilityops.local", 1, "Ready", now.isoformat()),
        ("Microsoft Teams Webhook", "Collaboration", "webhook://teams/facility-ops", 1, "Connected", now.isoformat()),
        ("Slack Operations Channel", "Collaboration", "webhook://slack/#facility-alerts", 0, "Paused", now.isoformat()),
    ]
    conn.executemany(
        "INSERT INTO integrations (name, category, endpoint, enabled, status, last_sync) VALUES (?, ?, ?, ?, ?, ?);",
        integ_rows,
    )

    # 14. SETTINGS
    settings_rows = [
        ("currency", "INR"),
        ("temp_unit", "C"),
        ("active_facility_id", "1"),
        ("stream_enabled", "true"),
        ("stream_interval", "6"),
        ("org_name", "Agentic FacilityOps AI Platform"),
    ]
    conn.executemany(
        "INSERT INTO settings (setting_key, setting_value) VALUES (?, ?);",
        settings_rows,
    )

    # 15. USERS
    users_rows = [
        ("Arjun Mehta", "arjun.mehta@facilityops.ai", "Facility Manager", hash_password("admin123")),
        ("Preethi S", "preethi@facilityops.ai", "Operations Lead", hash_password("demo123")),
    ]
    conn.executemany(
        "INSERT INTO users (full_name, email, role, password_hash) VALUES (?, ?, ?, ?);",
        users_rows,
    )
    conn.commit()


def run_telemetry_tick(facility_id: int = 1) -> dict[str, Any]:
    """Inserts a live telemetry update into SQLite and broadcasts it via SSE."""
    with DB_LOCK:
        conn = get_conn()
        try:
            now = now_iso()
            # 1. Insert fresh ENERGY_USAGE row
            last_e = conn.execute(
                "SELECT electricity_usage, water_usage, efficiency_score, hvac_load FROM energy_usage WHERE facility_id=? ORDER BY energy_id DESC LIMIT 1;",
                (facility_id,),
            ).fetchone()
            base_elec = float(last_e["electricity_usage"]) if last_e else 2800.0
            base_water = float(last_e["water_usage"]) if last_e else 480.0
            base_eff = float(last_e["efficiency_score"]) if last_e else 84.0
            elec = round(max(950.0, min(4800.0, base_elec + random.uniform(-65.0, 68.0))), 1)
            water = round(max(220.0, min(1400.0, base_water + random.uniform(-14.0, 16.0))), 1)
            eff = round(max(72.0, min(97.0, base_eff + random.uniform(-0.6, 0.7))), 1)
            hvac = round(max(36.0, min(55.0, (float(last_e["hvac_load"]) if last_e else 45.0) + random.uniform(-1.0, 1.0))), 1)
            saved = round(elec * 0.124 * 8.2, 2)
            carbon = round(elec * 0.41, 1)

            cur = conn.execute(
                """INSERT INTO energy_usage
                   (facility_id, timestamp, electricity_usage, water_usage, hvac_load, lighting_load, equipment_load, efficiency_score, cost_saved, carbon_kg)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);""",
                (facility_id, now, elec, water, hvac, 28.0, 18.0, eff, saved, carbon),
            )
            energy_id = cur.lastrowid

            # 2. Gently jitter one zone occupancy record
            zone_row = conn.execute(
                """SELECT * FROM occupancy_records
                   WHERE facility_id=? AND zone != 'Building Total'
                   ORDER BY RANDOM() LIMIT 1;""",
                (facility_id,),
            ).fetchone()
            updated_zone = None
            if zone_row:
                cap = max(10, int(zone_row["capacity"]))
                delta = random.randint(-3, 4)
                new_cnt = max(2, min(cap, int(zone_row["occupancy_count"]) + delta))
                conn.execute(
                    "UPDATE occupancy_records SET occupancy_count=?, timestamp=? WHERE occupancy_id=?;",
                    (new_cnt, now, zone_row["occupancy_id"]),
                )
                updated_zone = {
                    "occupancy_id": zone_row["occupancy_id"],
                    "zone": zone_row["zone"],
                    "occupancy_count": new_cnt,
                    "capacity": cap,
                    "timestamp": now,
                }

            # 3. Gently drift one asset's sensor readings
            asset_row = conn.execute(
                "SELECT * FROM assets WHERE facility_id=? AND asset_type IN ('Chiller','HVAC System','Pump') ORDER BY RANDOM() LIMIT 1;",
                (facility_id,),
            ).fetchone()
            updated_asset = None
            if asset_row:
                new_vib = round(max(0.5, min(6.5, float(asset_row["vibration_mms"]) + random.uniform(-0.15, 0.16))), 2)
                new_temp = round(max(19.0, min(84.0, float(asset_row["temperature_c"]) + random.uniform(-0.4, 0.45))), 1)
                conn.execute(
                    "UPDATE assets SET vibration_mms=?, temperature_c=? WHERE asset_id=?;",
                    (new_vib, new_temp, asset_row["asset_id"]),
                )
                updated_asset = {
                    "asset_id": asset_row["asset_id"],
                    "asset_name": asset_row["asset_name"],
                    "vibration_mms": new_vib,
                    "temperature_c": new_temp,
                    "status": asset_row["status"],
                }

            # Keep energy_usage table trimmed per facility so DB stays nimble
            conn.execute(
                """DELETE FROM energy_usage
                   WHERE facility_id=? AND energy_id NOT IN (
                     SELECT energy_id FROM energy_usage WHERE facility_id=? ORDER BY energy_id DESC LIMIT 120
                   );""",
                (facility_id, facility_id),
            )
            conn.commit()

            STREAM_STATE["tick_count"] += 1
            STREAM_STATE["last_tick"] = now

            payload = {
                "facility_id": facility_id,
                "tick": STREAM_STATE["tick_count"],
                "energy": {
                    "energy_id": energy_id,
                    "facility_id": facility_id,
                    "timestamp": now,
                    "electricity_usage": elec,
                    "water_usage": water,
                    "hvac_load": hvac,
                    "efficiency_score": eff,
                    "cost_saved": saved,
                    "carbon_kg": carbon,
                },
                "occupancy": updated_zone,
                "asset": updated_asset,
            }
            publish_event("telemetry", payload)
            return payload
        finally:
            conn.close()


def background_telemetry_loop() -> None:
    while True:
        interval = max(2, int(STREAM_STATE.get("interval_sec", 6)))
        time.sleep(interval)
        if not STREAM_STATE.get("enabled", True):
            continue
        try:
            run_telemetry_tick(1)
        except Exception as exc:
            print(f"[telemetry-loop] warning: {exc}")


def get_schema_info(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    result = []
    for table_name, meta in TABLE_META.items():
        cols_info = conn.execute(f"PRAGMA table_info({table_name});").fetchall()
        cnt = conn.execute(f"SELECT COUNT(*) FROM {table_name};").fetchone()[0]
        result.append(
            {
                "name": table_name,
                "label": meta["label"],
                "pk": meta["pk"],
                "core": meta["core"],
                "description": meta["description"],
                "fks": meta["fks"],
                "row_count": cnt,
                "columns": [
                    {
                        "name": c["name"],
                        "type": c["type"],
                        "notnull": bool(c["notnull"]),
                        "pk": bool(c["pk"]),
                        "default": c["dflt_value"],
                    }
                    for c in cols_info
                ],
            }
        )
    return result


def get_table_rows(
    conn: sqlite3.Connection,
    table: str,
    facility_id: int | None = None,
    limit: int = 200,
    query: str | None = None,
) -> list[dict[str, Any]]:
    meta = TABLE_META[table]
    pk = meta["pk"]
    sql = f"SELECT * FROM {table}"
    params: list[Any] = []
    where_parts: list[str] = []

    if table == "maintenance_records" and facility_id:
        sql = """SELECT m.*, a.asset_name, a.facility_id
                 FROM maintenance_records m
                 JOIN assets a ON a.asset_id = m.asset_id"""
        where_parts.append("a.facility_id = ?")
        params.append(facility_id)
    elif meta["facility_col"] and facility_id:
        where_parts.append(f"{meta['facility_col']} = ?")
        params.append(facility_id)

    if where_parts:
        sql += " WHERE " + " AND ".join(where_parts)

    if table in ("agent_config", "facilities"):
        sql += f" ORDER BY {pk} ASC"
    else:
        sql += f" ORDER BY {pk} DESC"

    sql += " LIMIT ?"
    params.append(max(1, min(1000, limit)))

    rows = [row_to_dict(r) for r in conn.execute(sql, params).fetchall()]
    if query:
        ql = query.lower()
        rows = [
            r for r in rows if r and any(ql in str(v).lower() for v in r.values() if v is not None)
        ]
    return [r for r in rows if r is not None]


def build_bootstrap(conn: sqlite3.Connection, facility_id: int) -> dict[str, Any]:
    facilities = [row_to_dict(r) for r in conn.execute("SELECT * FROM facilities ORDER BY facility_id ASC;").fetchall()]
    valid_ids = [f["facility_id"] for f in facilities if f]
    if facility_id not in valid_ids and valid_ids:
        facility_id = valid_ids[0]

    settings = {
        r["setting_key"]: r["setting_value"]
        for r in conn.execute("SELECT setting_key, setting_value FROM settings;").fetchall()
    }

    return {
        "engine": "sqlite",
        "db_path": str(DB_PATH.name),
        "active_facility_id": facility_id,
        "stream": dict(STREAM_STATE),
        "settings": settings,
        "facilities": facilities,
        "assets": get_table_rows(conn, "assets", facility_id, 200),
        "maintenance_records": get_table_rows(conn, "maintenance_records", facility_id, 200),
        "energy_usage": list(reversed(get_table_rows(conn, "energy_usage", facility_id, 60))),
        "occupancy_records": get_table_rows(conn, "occupancy_records", facility_id, 100),
        "security_events": get_table_rows(conn, "security_events", facility_id, 100),
        "cost_reports": get_table_rows(conn, "cost_reports", facility_id, 100),
        "alerts": get_table_rows(conn, "alerts", facility_id, 100),
        "recommendations": get_table_rows(conn, "recommendations", facility_id, 100),
        "schedules": get_table_rows(conn, "schedules", facility_id, 100),
        "agent_logs": get_table_rows(conn, "agent_logs", facility_id, 60),
        "agent_config": get_table_rows(conn, "agent_config", None, 20),
        "integrations": get_table_rows(conn, "integrations", None, 50),
        "schema": get_schema_info(conn),
    }


def trigger_scenario(conn: sqlite3.Connection, scenario: str, facility_id: int) -> dict[str, Any]:
    now = now_iso()
    today = dt.date.today().isoformat()
    created_items: list[str] = []

    if scenario == "energy_spike":
        conn.execute(
            """INSERT INTO energy_usage
               (facility_id, timestamp, electricity_usage, water_usage, hvac_load, lighting_load, equipment_load, efficiency_score, cost_saved, carbon_kg)
               VALUES (?, ?, 4380, 620, 56, 30, 19, 73.5, 1900, 1795.8);""",
            (facility_id, now),
        )
        conn.execute(
            """INSERT INTO alerts
               (facility_id, alert_type, source_agent, message, severity, status, channel_log, created_at)
               VALUES (?, 'Energy Spike', 'Energy Agent', 'Demand surge +18.7% detected in West Wing HVAC bank.', 'High', 'Active', 'Dashboard, Email, Teams', ?);""",
            (facility_id, now),
        )
        conn.execute(
            """INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at)
               VALUES (?, 'energy', 'Decide', 'Energy Spike Scenario active: recommending immediate peak shaving on Chiller-2.', 'warn', ?);""",
            (facility_id, now),
        )
        created_items = ["ENERGY_USAGE +1 (4,380 kWh)", "ALERTS +1 (High)", "AGENT_LOGS +1"]

    elif scenario == "equipment_fault":
        asset = conn.execute(
            "SELECT asset_id, asset_name FROM assets WHERE facility_id=? AND asset_name LIKE '%AHU-14%' LIMIT 1;",
            (facility_id,),
        ).fetchone()
        if not asset:
            asset = conn.execute(
                "SELECT asset_id, asset_name FROM assets WHERE facility_id=? LIMIT 1;", (facility_id,)
            ).fetchone()
        if asset:
            conn.execute(
                "UPDATE assets SET status='Critical', health_score=44, vibration_mms=4.8, temperature_c=74.0 WHERE asset_id=?;",
                (asset["asset_id"],),
            )
            wo_code = f"WO-{random.randint(2900, 9999)}"
            conn.execute(
                """INSERT INTO maintenance_records
                   (asset_id, work_order_code, issue_type, priority, assigned_team, estimated_cost, maintenance_date, status)
                   VALUES (?, ?, ?, 'Critical', 'Tech Team Alpha', 34000, ?, 'In Progress');""",
                (asset["asset_id"], wo_code, f"{asset['asset_name']} Vibration Anomaly (4.8 mm/s)", today),
            )
            conn.execute(
                """INSERT INTO alerts
                   (facility_id, alert_type, source_agent, message, severity, status, channel_log, created_at)
                   VALUES (?, 'Predictive Fault', 'Maintenance Agent', ?, 'High', 'Active', 'Dashboard, SMS, Email', ?);""",
                (facility_id, f"{asset['asset_name']} bearing wear risk 94% — auto-dispatched {wo_code}.", now),
            )
            conn.execute(
                """INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at)
                   VALUES (?, 'maintenance', 'Act', ?, 'danger', ?);""",
                (facility_id, f"OADAV completed: {wo_code} created for {asset['asset_name']} (prevented ₹45,000 downtime).", now),
            )
            created_items = [f"ASSET updated ({asset['asset_name']} Critical)", f"MAINTENANCE_RECORDS +1 ({wo_code})", "ALERTS +1"]

    elif scenario == "low_occupancy":
        conn.execute(
            "UPDATE occupancy_records SET occupancy_count = MAX(4, CAST(capacity * 0.24 AS INTEGER)), timestamp=? WHERE facility_id=? AND zone IN ('Conference Hall','Meeting Rooms','Open Workspace');",
            (now, facility_id),
        )
        conn.execute(
            """INSERT INTO alerts
               (facility_id, alert_type, source_agent, message, severity, status, channel_log, created_at)
               VALUES (?, 'Occupancy Optimization', 'Occupancy Agent', 'Low occupancy (24%) detected — HVAC eco-setback ready.', 'Low', 'Active', 'Dashboard', ?);""",
            (facility_id, now),
        )
        conn.execute(
            """INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at)
               VALUES (?, 'occupancy', 'Act', 'Switched low-density zones to Eco-Mode ventilation (-22% airflow).', 'success', ?);""",
            (facility_id, now),
        )
        created_items = ["OCCUPANCY_RECORDS updated (24% eco-mode)", "ALERTS +1 (Low)", "AGENT_LOGS +1"]

    elif scenario == "maintenance_alert":
        asset = conn.execute(
            "SELECT asset_id, asset_name FROM assets WHERE facility_id=? AND asset_name LIKE '%Pump%' LIMIT 1;",
            (facility_id,),
        ).fetchone()
        if asset:
            conn.execute(
                "UPDATE assets SET status='Critical', health_score=48, vibration_mms=4.2, temperature_c=68.5 WHERE asset_id=?;",
                (asset["asset_id"],),
            )
            conn.execute(
                """INSERT INTO alerts
                   (facility_id, alert_type, source_agent, message, severity, status, channel_log, created_at)
                   VALUES (?, 'Bearing Wear Risk', 'Maintenance Agent', ?, 'High', 'Active', 'Dashboard, Teams, Email', ?);""",
                (facility_id, f"{asset['asset_name']} bearing wear reached 92% critical risk.", now),
            )
            conn.execute(
                """INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at)
                   VALUES (?, 'maintenance', 'Analyze', ?, 'warn', ?);""",
                (facility_id, f"{asset['asset_name']} RUL dropped to 6 days. Recommended proactive overhaul.", now),
            )
            created_items = [f"ASSET updated ({asset['asset_name']})", "ALERTS +1 (High)", "AGENT_LOGS +1"]

    elif scenario == "security_breach":
        conn.execute(
            """INSERT INTO security_events
               (facility_id, event_type, severity, location, status, timestamp)
               VALUES (?, 'Unauthorized badge clone detected', 'High', 'Data Center Door A1', 'Open', ?);""",
            (facility_id, now),
        )
        conn.execute(
            """INSERT INTO alerts
               (facility_id, alert_type, source_agent, message, severity, status, channel_log, created_at)
               VALUES (?, 'Security Incident', 'Security Agent', 'Unauthorized badge clone attempt blocked at Data Center Door A1.', 'High', 'Active', 'Dashboard, SMS, Email, Slack', ?);""",
            (facility_id, now),
        )
        conn.execute(
            """INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at)
               VALUES (?, 'security', 'Act', 'Locked down Door A1, flagged CCTV feed, notified Security Lead via SMS.', 'danger', ?);""",
            (facility_id, now),
        )
        created_items = ["SECURITY_EVENTS +1 (High)", "ALERTS +1 (High)", "AGENT_LOGS +1"]
    else:
        raise ValueError(f"Unknown scenario: {scenario}")

    conn.commit()
    result = {"scenario": scenario, "facility_id": facility_id, "changes": created_items, "timestamp": now}
    publish_event("mutation", {"action": "scenario", **result})
    return result


class FacilityOpsHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Clean concise console log
        if "/api/stream" in (args[0] if args else ""):
            return
        print(f"[HTTP] {self.address_string()} - {format % args}")

    def send_json(self, data: Any, status: int = 200) -> None:
        body = json.dumps(data, default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw.strip() else {}

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/stream":
            self.handle_sse()
            return

        if path.startswith("/api/"):
            self.handle_api_get(path, qs)
            return

        self.serve_static(path)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            body = self.read_json_body()
        except Exception:
            self.send_json({"error": "Invalid JSON body"}, 400)
            return

        try:
            with DB_LOCK:
                conn = get_conn()
                try:
                    # Table create
                    m = re.match(r"^/api/table/([a-z_]+)$", path)
                    if m:
                        table = m.group(1)
                        if table not in TABLE_META:
                            self.send_json({"error": "Unknown table"}, 404)
                            return
                        cols = [c["name"] for c in conn.execute(f"PRAGMA table_info({table});").fetchall()]
                        pk = TABLE_META[table]["pk"]
                        insert_cols = []
                        insert_vals = []
                        for k, v in body.items():
                            if k in cols and k != pk and SAFE_IDENT_RE.match(k):
                                insert_cols.append(k)
                                insert_vals.append(v)
                        # sensible timestamp defaults
                        for auto_ts in ("timestamp", "created_at", "maintenance_date", "report_date", "updated_at"):
                            if auto_ts in cols and auto_ts not in insert_cols:
                                insert_cols.append(auto_ts)
                                insert_vals.append(dt.date.today().isoformat() if "date" in auto_ts else now_iso())
                        if not insert_cols:
                            self.send_json({"error": "No valid columns supplied"}, 400)
                            return
                        placeholders = ", ".join(["?"] * len(insert_cols))
                        sql = f"INSERT INTO {table} ({', '.join(insert_cols)}) VALUES ({placeholders});"
                        cur = conn.execute(sql, insert_vals)
                        new_id = cur.lastrowid
                        row = row_to_dict(conn.execute(f"SELECT * FROM {table} WHERE {pk}=?;", (new_id,)).fetchone())
                        conn.commit()
                        publish_event("mutation", {"action": "create", "table": table, "id": new_id, "row": row})
                        self.send_json({"ok": True, "id": new_id, "row": row}, 201)
                        return

                    # Recommendation apply
                    m = re.match(r"^/api/recommendations/(\d+)/apply$", path)
                    if m:
                        rec_id = int(m.group(1))
                        rec = conn.execute("SELECT * FROM recommendations WHERE rec_id=?;", (rec_id,)).fetchone()
                        if not rec:
                            self.send_json({"error": "Recommendation not found"}, 404)
                            return
                        if rec["status"] == "Applied":
                            self.send_json({"ok": True, "already": True, "row": row_to_dict(rec)})
                            return
                        conn.execute("UPDATE recommendations SET status='Applied' WHERE rec_id=?;", (rec_id,))
                        now = now_iso()
                        if float(rec["savings_inr"] or 0) > 0:
                            cat_map = {
                                "energy": "Energy Costs",
                                "maintenance": "Maintenance",
                                "occupancy": "Administrative",
                                "cost": "Administrative",
                            }
                            cat = cat_map.get(rec["agent_key"], "Energy Costs")
                            conn.execute(
                                """INSERT INTO cost_reports
                                   (facility_id, category, amount, budget, savings, vendor, report_date)
                                   VALUES (?, ?, 0, 0, ?, 'AI Agent Optimization', ?);""",
                                (rec["facility_id"], cat, float(rec["savings_inr"]), dt.date.today().isoformat()),
                            )
                        conn.execute(
                            """INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at)
                               VALUES (?, ?, 'Verify', ?, 'success', ?);""",
                            (rec["facility_id"], rec["agent_key"], f"Applied recommendation: {rec['title']} ({rec['impact_label']}).", now),
                        )
                        conn.commit()
                        updated = row_to_dict(conn.execute("SELECT * FROM recommendations WHERE rec_id=?;", (rec_id,)).fetchone())
                        publish_event("mutation", {"action": "apply_recommendation", "table": "recommendations", "row": updated})
                        self.send_json({"ok": True, "row": updated})
                        return

                    # Alert escalate to maintenance work order
                    m = re.match(r"^/api/alerts/(\d+)/escalate$", path)
                    if m:
                        alert_id = int(m.group(1))
                        alert = conn.execute("SELECT * FROM alerts WHERE alert_id=?;", (alert_id,)).fetchone()
                        if not alert:
                            self.send_json({"error": "Alert not found"}, 404)
                            return
                        asset = conn.execute(
                            "SELECT asset_id FROM assets WHERE facility_id=? ORDER BY health_score ASC LIMIT 1;",
                            (alert["facility_id"],),
                        ).fetchone()
                        if not asset:
                            self.send_json({"error": "No assets available for facility"}, 400)
                            return
                        wo_code = f"WO-{random.randint(3000, 9999)}"
                        conn.execute(
                            """INSERT INTO maintenance_records
                               (asset_id, work_order_code, issue_type, priority, assigned_team, estimated_cost, maintenance_date, status)
                               VALUES (?, ?, ?, ?, 'Tech Team Alpha', 15000, ?, 'Open');""",
                            (
                                asset["asset_id"],
                                wo_code,
                                f"Escalated: {alert['message']}",
                                "High" if alert["severity"] in ("High", "Critical") else "Medium",
                                dt.date.today().isoformat(),
                            ),
                        )
                        conn.execute(
                            "UPDATE alerts SET status='Escalated', channel_log='Dashboard, Email, SMS, Teams' WHERE alert_id=?;",
                            (alert_id,),
                        )
                        conn.execute(
                            """INSERT INTO agent_logs (facility_id, agent_key, stage, message, level, created_at)
                               VALUES (?, 'maintenance', 'Act', ?, 'action', ?);""",
                            (alert["facility_id"], f"Alert #{alert_id} escalated to {wo_code} via Email/SMS/Teams.", now_iso()),
                        )
                        conn.commit()
                        publish_event("mutation", {"action": "escalate_alert", "table": "alerts", "alert_id": alert_id, "work_order_code": wo_code})
                        self.send_json({"ok": True, "work_order_code": wo_code})
                        return

                    # Scenarios
                    m = re.match(r"^/api/scenarios/([a-z_]+)$", path)
                    if m:
                        fid = int(body.get("facility_id", 1))
                        res = trigger_scenario(conn, m.group(1), fid)
                        self.send_json({"ok": True, **res})
                        return

                    # Telemetry control
                    if path == "/api/stream/toggle":
                        STREAM_STATE["enabled"] = bool(body.get("enabled", not STREAM_STATE["enabled"]))
                        if "interval_sec" in body:
                            STREAM_STATE["interval_sec"] = max(2, min(60, int(body["interval_sec"])))
                        conn.execute(
                            "INSERT OR REPLACE INTO settings (setting_key, setting_value) VALUES ('stream_enabled', ?);",
                            ("true" if STREAM_STATE["enabled"] else "false",),
                        )
                        conn.commit()
                        publish_event("stream_state", dict(STREAM_STATE))
                        self.send_json({"ok": True, "stream": dict(STREAM_STATE)})
                        return

                    if path == "/api/stream/step":
                        fid = int(body.get("facility_id", 1))
                        conn.close()
                        payload = run_telemetry_tick(fid)
                        self.send_json({"ok": True, **payload})
                        return

                    if path == "/api/reset":
                        seed_database(conn, force=True)
                        publish_event("mutation", {"action": "reset", "table": "all"})
                        self.send_json({"ok": True, "message": "Database reset and re-seeded successfully."})
                        return

                    # Auth
                    if path == "/api/auth/login":
                        email = str(body.get("email", "")).strip().lower()
                        pw = str(body.get("password", ""))
                        user = conn.execute("SELECT * FROM users WHERE lower(email)=?;", (email,)).fetchone()
                        if not user:
                            # Convenient local fallback demo login for instant offline access
                            if email in ("demo", "admin", "arjun"):
                                user = conn.execute("SELECT * FROM users ORDER BY user_id ASC LIMIT 1;").fetchone()
                            else:
                                self.send_json({"error": "Account not found. Please sign up first."}, 401)
                                return
                        elif pw and user["password_hash"] != hash_password(pw):
                            self.send_json({"error": "Incorrect password."}, 401)
                            return
                        safe_user = {k: user[k] for k in ("user_id", "full_name", "email", "role")}
                        self.send_json({"ok": True, "user": safe_user})
                        return

                    if path == "/api/auth/signup":
                        name = str(body.get("full_name", "")).strip() or "Facility Operator"
                        email = str(body.get("email", "")).strip().lower()
                        pw = str(body.get("password", "demo123"))
                        role = str(body.get("role", "Facility Manager")).strip() or "Facility Manager"
                        if not email:
                            self.send_json({"error": "Email is required."}, 400)
                            return
                        exists = conn.execute("SELECT user_id FROM users WHERE lower(email)=?;", (email,)).fetchone()
                        if exists:
                            self.send_json({"error": "An account with this email already exists."}, 409)
                            return
                        cur = conn.execute(
                            "INSERT INTO users (full_name, email, role, password_hash) VALUES (?, ?, ?, ?);",
                            (name, email, role, hash_password(pw)),
                        )
                        conn.commit()
                        safe_user = {"user_id": cur.lastrowid, "full_name": name, "email": email, "role": role}
                        self.send_json({"ok": True, "user": safe_user}, 201)
                        return

                    self.send_json({"error": f"Unknown endpoint: {path}"}, 404)
                finally:
                    try:
                        conn.close()
                    except Exception:
                        pass
        except Exception as exc:
            self.send_json({"error": str(exc)}, 500)

    def do_PUT(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            body = self.read_json_body()
        except Exception:
            self.send_json({"error": "Invalid JSON body"}, 400)
            return

        with DB_LOCK:
            conn = get_conn()
            try:
                if path == "/api/settings":
                    for k, v in body.items():
                        conn.execute(
                            "INSERT OR REPLACE INTO settings (setting_key, setting_value) VALUES (?, ?);",
                            (str(k), str(v)),
                        )
                    conn.commit()
                    publish_event("mutation", {"action": "settings", "settings": body})
                    self.send_json({"ok": True, "settings": body})
                    return

                m = re.match(r"^/api/table/([a-z_]+)/([^/]+)$", path)
                if m:
                    table, row_id = m.group(1), urllib.parse.unquote(m.group(2))
                    if table not in TABLE_META:
                        self.send_json({"error": "Unknown table"}, 404)
                        return
                    pk = TABLE_META[table]["pk"]
                    cols = [c["name"] for c in conn.execute(f"PRAGMA table_info({table});").fetchall()]
                    set_parts = []
                    vals = []
                    for k, v in body.items():
                        if k in cols and k != pk and SAFE_IDENT_RE.match(k):
                            set_parts.append(f"{k}=?")
                            vals.append(v)
                    if "updated_at" in cols and "updated_at" not in body:
                        set_parts.append("updated_at=?")
                        vals.append(now_iso())
                    if not set_parts:
                        self.send_json({"error": "No valid columns to update"}, 400)
                        return
                    vals.append(row_id)
                    conn.execute(f"UPDATE {table} SET {', '.join(set_parts)} WHERE {pk}=?;", vals)
                    conn.commit()
                    updated = row_to_dict(conn.execute(f"SELECT * FROM {table} WHERE {pk}=?;", (row_id,)).fetchone())
                    publish_event("mutation", {"action": "update", "table": table, "id": row_id, "row": updated})
                    self.send_json({"ok": True, "row": updated})
                    return

                self.send_json({"error": f"Unknown endpoint: {path}"}, 404)
            except Exception as exc:
                self.send_json({"error": str(exc)}, 500)
            finally:
                conn.close()

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        m = re.match(r"^/api/table/([a-z_]+)/([^/]+)$", path)
        if not m:
            self.send_json({"error": f"Unknown endpoint: {path}"}, 404)
            return
        table, row_id = m.group(1), urllib.parse.unquote(m.group(2))
        if table not in TABLE_META:
            self.send_json({"error": "Unknown table"}, 404)
            return
        pk = TABLE_META[table]["pk"]
        with DB_LOCK:
            conn = get_conn()
            try:
                conn.execute(f"DELETE FROM {table} WHERE {pk}=?;", (row_id,))
                conn.commit()
                publish_event("mutation", {"action": "delete", "table": table, "id": row_id})
                self.send_json({"ok": True, "deleted_id": row_id})
            except Exception as exc:
                self.send_json({"error": str(exc)}, 500)
            finally:
                conn.close()

    def handle_api_get(self, path: str, qs: dict[str, list[str]]) -> None:
        with DB_LOCK:
            conn = get_conn()
            try:
                fid_str = qs.get("facility_id", [None])[0]
                fid = int(fid_str) if fid_str and fid_str.isdigit() else None

                if path == "/api/health":
                    counts = {
                        t: conn.execute(f"SELECT COUNT(*) FROM {t};").fetchone()[0]
                        for t in TABLE_META
                    }
                    self.send_json(
                        {
                            "ok": True,
                            "engine": "sqlite",
                            "db_file": DB_PATH.name,
                            "stream": dict(STREAM_STATE),
                            "table_counts": counts,
                            "timestamp": now_iso(),
                        }
                    )
                    return

                if path == "/api/bootstrap":
                    self.send_json(build_bootstrap(conn, fid or 1))
                    return

                if path == "/api/schema":
                    self.send_json({"tables": get_schema_info(conn)})
                    return

                if path == "/api/settings":
                    settings = {
                        r["setting_key"]: r["setting_value"]
                        for r in conn.execute("SELECT setting_key, setting_value FROM settings;").fetchall()
                    }
                    self.send_json(settings)
                    return

                m = re.match(r"^/api/table/([a-z_]+)$", path)
                if m:
                    table = m.group(1)
                    if table not in TABLE_META:
                        self.send_json({"error": "Unknown table"}, 404)
                        return
                    limit = int(qs.get("limit", ["200"])[0])
                    q = qs.get("q", [None])[0]
                    rows = get_table_rows(conn, table, fid, limit, q)
                    self.send_json({"table": table, "rows": rows, "count": len(rows)})
                    return

                if path == "/api/export/all":
                    dump = {t: get_table_rows(conn, t, None, 1000) for t in TABLE_META}
                    body = json.dumps({"exported_at": now_iso(), "database": "facilityops.db", "tables": dump}, indent=2, default=str).encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Content-Disposition", 'attachment; filename="facilityops_database_export.json"')
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return

                m = re.match(r"^/api/export/([a-z_]+)$", path)
                if m:
                    table = m.group(1)
                    if table not in TABLE_META:
                        self.send_json({"error": "Unknown table"}, 404)
                        return
                    fmt = qs.get("format", ["csv"])[0].lower()
                    rows = get_table_rows(conn, table, fid, 1000)
                    if fmt == "json":
                        body = json.dumps(rows, indent=2, default=str).encode("utf-8")
                        self.send_response(200)
                        self.send_header("Content-Type", "application/json; charset=utf-8")
                        self.send_header("Content-Disposition", f'attachment; filename="{table}.json"')
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                        return
                    buf = io.StringIO()
                    if rows:
                        writer = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
                        writer.writeheader()
                        writer.writerows(rows)
                    body = buf.getvalue().encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/csv; charset=utf-8")
                    self.send_header("Content-Disposition", f'attachment; filename="{table}.csv"')
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return

                self.send_json({"error": f"Unknown endpoint: {path}"}, 404)
            except Exception as exc:
                self.send_json({"error": str(exc)}, 500)
            finally:
                conn.close()

    def handle_sse(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()

        q: queue.Queue[str] = queue.Queue(maxsize=100)
        with SUBSCRIBERS_LOCK:
            SUBSCRIBERS.append(q)

        try:
            hello = json.dumps({"engine": "sqlite", "stream": dict(STREAM_STATE), "timestamp": now_iso()})
            self.wfile.write(f"event: connected\ndata: {hello}\n\n".encode("utf-8"))
            self.wfile.flush()
            while True:
                try:
                    msg = q.get(timeout=15)
                    self.wfile.write(msg.encode("utf-8"))
                    self.wfile.flush()
                except queue.Empty:
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with SUBSCRIBERS_LOCK:
                if q in SUBSCRIBERS:
                    SUBSCRIBERS.remove(q)

    def serve_static(self, raw_path: str) -> None:
        rel = "index.html" if raw_path in ("/", "") else raw_path.lstrip("/")
        if rel == "dashboard":
            rel = "dashboard.html"
        # Prevent path traversal
        candidate = (ROOT_DIR / rel).resolve()
        if not str(candidate).startswith(str(ROOT_DIR)) or not candidate.is_file():
            self.send_response(404)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"Not Found")
            return
        # Don't expose SQLite DB file directly via static handler
        if candidate.suffix.lower() in (".db", ".db-wal", ".db-shm", ".py"):
            self.send_response(403)
            self.end_headers()
            return
        ctype, _ = mimetypes.guess_type(str(candidate))
        data = candidate.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "localhost"


def main() -> None:
    with DB_LOCK:
        conn = get_conn()
        init_schema(conn)
        seed_database(conn, force=False)
        conn.close()

    t = threading.Thread(target=background_telemetry_loop, daemon=True)
    t.start()

    server = ThreadingHTTPServer((DEFAULT_HOST, DEFAULT_PORT), FacilityOpsHandler)
    lan_ip = get_lan_ip()
    print("=" * 64)
    print("  Agentic FacilityOps AI Platform — Real-Time Server")
    print("=" * 64)
    print(f"  Database   : {DB_PATH}")
    print(f"  Local URL  : http://localhost:{DEFAULT_PORT}/dashboard.html")
    print(f"  Other Dev. : http://{lan_ip}:{DEFAULT_PORT}/dashboard.html")
    print(f"  Landing    : http://{lan_ip}:{DEFAULT_PORT}/")
    print(f"  SSE Stream : http://{lan_ip}:{DEFAULT_PORT}/api/stream")
    print(f"  Binding    : {DEFAULT_HOST}:{DEFAULT_PORT} (LAN & Cloud Ready)")
    print("=" * 64)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down gracefully...")
        server.server_close()


if __name__ == "__main__":
    main()
