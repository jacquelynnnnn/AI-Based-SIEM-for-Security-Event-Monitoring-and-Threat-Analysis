
import json
import sqlite3
import time

from contextlib import closing
from pathlib import Path

import pandas as pd

from flask import (
    Flask,
    jsonify,
    request,
    send_file,
    send_from_directory
)

from .detector import Detector, ROOT


MAX_BATCH = 5000

RANK = """
CASE severity
    WHEN 'Critical' THEN 0
    WHEN 'High' THEN 1
    WHEN 'Medium' THEN 2
    ELSE 3
END
"""


def create_app(
    db_path=ROOT / "alerts.db",
    sample_path=ROOT / "artifacts" / "sample_events.csv"
):

    app = Flask(__name__)
    det = Detector()

    # ==========================================
    # DATABASE CONNECTION
    # ==========================================

    def db():
        return sqlite3.connect(db_path)

    # ==========================================
    # CREATE DATABASE TABLES
    # ==========================================

    with closing(db()) as con, con:

        con.execute("""
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY,
                ts TEXT,
                label TEXT,
                kind TEXT,
                severity TEXT,
                confidence REAL,
                score REAL,
                explanation TEXT
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS counters (
                name TEXT PRIMARY KEY,
                n INTEGER
            )
        """)

        con.execute("""
            INSERT OR IGNORE INTO counters
            VALUES ('events', 0)
        """)

    # ==========================================
    # INGEST SECURITY EVENTS
    # ==========================================

    def ingest(events):

        res = det.analyse(events)

        with closing(db()) as con, con:

            for r in res:

                if r["alert"]:

                    con.execute("""
                        INSERT INTO alerts (
                            ts,
                            label,
                            kind,
                            severity,
                            confidence,
                            score,
                            explanation
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, (
                        time.strftime("%Y-%m-%d %H:%M:%S"),
                        r["label"],
                        r["kind"],
                        r["severity"],
                        r["confidence"],
                        r["score"],
                        json.dumps(r["explanation"])
                    ))

            con.execute("""
                UPDATE counters
                SET n = n + ?
                WHERE name = 'events'
            """, (len(res),))

        return res

    # ==========================================
    # DASHBOARD FILE ROUTES
    # ==========================================

    @app.get("/")
    def home():

        return send_file(
            Path(__file__).with_name("dashboard.html")
        )

    @app.get("/dashboard.css")
    def dashboard_css():

        return send_from_directory(
            Path(__file__).parent,
            "dashboard.css"
        )

    @app.get("/dashboard.js")
    def dashboard_js():

        return send_from_directory(
            Path(__file__).parent,
            "dashboard.js"
        )

    # ==========================================
    # API: INGEST EVENTS
    # ==========================================

    @app.post("/api/ingest")
    def api_ingest():

        events = request.get_json(silent=True)

        if (
            not isinstance(events, list)
            or not events
            or not all(isinstance(e, dict) for e in events)
        ):

            return jsonify(
                error="send a non-empty JSON list of event objects"
            ), 400

        if len(events) > MAX_BATCH:

            return jsonify(
                error=f"batch too large (max {MAX_BATCH})"
            ), 413

        t = time.perf_counter()

        try:

            res = ingest(events)

        except ValueError as e:

            return jsonify(error=str(e)), 400

        return jsonify(
            results=res,
            alerts_raised=sum(r["alert"] for r in res),
            latency_ms=round(
                (time.perf_counter() - t) * 1000,
                2
            )
        )

    # ==========================================
    # API: SIMULATE SECURITY EVENTS
    # ==========================================

    @app.post("/api/simulate")
    def api_simulate():

        n = min(
            max(request.args.get("n", 50, type=int), 1),
            500
        )

        try:

            df = pd.read_csv(sample_path)

            if df.empty:
                return jsonify(error="Sample dataset is empty"), 400

            batch = (
                df.sample(min(n, len(df)))
                .drop(columns=["Label"], errors="ignore")
                .to_dict("records")
            )

            res = ingest(batch)

            return jsonify(
                events=len(batch),
                alerts_raised=sum(r["alert"] for r in res)
            )

        except FileNotFoundError:

            return jsonify(
                error="Sample events dataset not found"
            ), 404

        except ValueError as e:

            return jsonify(error=str(e)), 400

    # ==========================================
    # API: GET SECURITY ALERTS
    # ==========================================

    @app.get("/api/alerts")
    def api_alerts():

        limit = min(
            max(request.args.get("limit", 50, type=int), 1),
            500
        )

        with closing(db()) as con:

            rows = con.execute(f"""
                SELECT
                    ts,
                    label,
                    kind,
                    severity,
                    confidence,
                    score,
                    explanation
                FROM alerts
                ORDER BY {RANK}, id DESC
                LIMIT ?
            """, (limit,)).fetchall()

        alerts = []

        for r in rows:

            try:
                explanation = json.loads(r[6])
            except (TypeError, json.JSONDecodeError):
                explanation = r[6] or ""

            alerts.append({
                "ts": r[0],
                "label": r[1],
                "kind": r[2],
                "severity": r[3],
                "confidence": r[4],
                "score": r[5],
                "explanation": explanation
            })

        return jsonify(alerts)

    # ==========================================
    # API: GET DASHBOARD STATISTICS
    # ==========================================

    @app.get("/api/stats")
    def api_stats():

        with closing(db()) as con:

            events = con.execute("""
                SELECT n
                FROM counters
                WHERE name = 'events'
            """).fetchone()[0]

            by = dict(con.execute("""
                SELECT severity, COUNT(*)
                FROM alerts
                GROUP BY severity
            """).fetchall())

        return jsonify({

            "events processed": events,

            "alerts": sum(by.values()),

            "critical": by.get("Critical", 0),

            "high": by.get("High", 0),

            "medium": by.get("Medium", 0),

            "low": by.get("Low", 0)

        })

    return app




# ==========================================
# RUN APPLICATION
# ==========================================

if __name__ == "__main__":

    create_app().run(
        host="127.0.0.1",
        port=5000,
        debug=True
    )
