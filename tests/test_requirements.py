import time
from pathlib import Path
import pandas as pd
import pytest
from src.app import create_app

ROOT = Path(__file__).resolve().parents[1]
S = pd.read_csv(ROOT / "artifacts" / "sample_events.csv")
FEATS = [c for c in S.columns if c != "Label"]

@pytest.fixture()
def client(tmp_path):
    return create_app(db_path=tmp_path / "test.db").test_client()

def rows(df):
    return df[FEATS].to_dict("records")

def test_FR1_ingest_returns_one_result_per_event(client):
    r = client.post("/api/ingest", json=rows(S.head(20))).get_json()
    assert len(r["results"]) == 20

def test_FR2_detects_attacks(client):                    # target: recall >= 0.95
    att = S[S.Label != "BENIGN"]
    r = client.post("/api/ingest", json=rows(att)).get_json()["results"]
    assert sum(x["label"] != "BENIGN" for x in r) / len(r) >= 0.95

def test_NFR1_false_alarm_rate(client):                  # target: <= 2% of benign events raise an attack alert
    ben = S[S.Label == "BENIGN"]
    r = client.post("/api/ingest", json=rows(ben)).get_json()["results"]
    assert sum(x["kind"] == "attack" for x in r) / len(r) <= 0.02

def test_FR3_alerts_have_severity_and_explanation(client):
    r = client.post("/api/ingest", json=rows(S[S.Label == "DoS"].head(10))).get_json()["results"]
    alerts = [x for x in r if x["alert"]]
    assert alerts and all(x["severity"] and len(x["explanation"]) == 3 for x in alerts)

def test_FR4_alerts_stored_and_sorted_by_severity(client):
    client.post("/api/ingest", json=rows(S.head(200)))
    a = client.get("/api/alerts?limit=100").get_json()
    order = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
    ranks = [order[x["severity"]] for x in a]
    assert len(a) > 0 and ranks == sorted(ranks)

def test_FR5_dashboard_is_served(client):
    assert client.get("/").status_code == 200

def test_NFR2_rejects_missing_features(client):
    assert client.post("/api/ingest", json=[{"bad": 1}]).status_code == 400

def test_NFR2_rejects_non_numeric_values(client):
    row = rows(S.head(1))[0]
    row[FEATS[0]] = "abc"
    assert client.post("/api/ingest", json=[row]).status_code == 400

def test_NFR2_rejects_oversized_batch(client):
    assert client.post("/api/ingest", json=rows(S.head(1)) * 5001).status_code == 413

def test_NFR3_throughput(client):                        # target: 1000 events in under 5 seconds
    t = time.time()
    client.post("/api/ingest", json=rows(S.head(1000)))
    assert time.time() - t < 5

def test_FR2_each_attack_family_detected(client):        # target: recall >= 0.90 for every family
    r = client.post("/api/ingest", json=rows(S)).get_json()["results"]
    df = pd.DataFrame(r)
    df["true"] = S["Label"].values
    for fam in df["true"].unique():
        if fam != "BENIGN":
            assert (df[df["true"] == fam]["label"] != "BENIGN").mean() >= 0.90, fam