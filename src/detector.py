from pathlib import Path
import joblib, numpy as np, pandas as pd

ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT / "artifacts" / "final_model.joblib"

# Design choice, not validated: how serious each attack family is
FAMILY_WEIGHT = {"DoS": 3, "DDoS": 3, "BruteForce": 3, "Bot": 3, "WebAttack": 2, "PortScan": 2}

class Detector:
    def __init__(self, path=MODEL_PATH):
        b = joblib.load(path)
        self.scaler, self.model, self.le, self.iso = b["scaler"], b["model"], b["label_encoder"], b["iso"]
        self.features, self.importance = b["features"], b["importance"]

    def analyse(self, events):
        df = pd.DataFrame(events)
        missing = [f for f in self.features if f not in df.columns]
        if missing:
            raise ValueError(f"missing features: {missing[:5]}")
        try:
            X = df[self.features].astype("float32")
        except (ValueError, TypeError):
            raise ValueError("feature values must be numbers")
        if not np.isfinite(X.to_numpy()).all():
            raise ValueError("feature values must be finite numbers")

        Z = self.scaler.transform(X)
        proba = self.model.predict_proba(Z)
        labels = self.le.inverse_transform(proba.argmax(axis=1))
        conf = proba.max(axis=1)
        anomalous = self.iso.predict(Z) == -1
        imp = np.array([self.importance[f] for f in self.features])

        out = []
        for i in range(len(X)):
            lab = str(labels[i])
            attack = lab != "BENIGN"
            if not attack and not anomalous[i]:
                out.append({"label": "BENIGN", "confidence": float(conf[i]),
                            "anomaly": False, "alert": False, "kind": None})
                continue
            if attack:
                score = FAMILY_WEIGHT.get(lab, 2) * float(conf[i]) + (0.5 if anomalous[i] else 0.0)
                severity = "Critical" if score >= 2.5 else "High" if score >= 1.5 else "Medium"
                kind = "attack"
            else:                                   # benign to XGBoost but unusual to Isolation Forest
                score, severity, kind = 0.6, "Low", "anomaly"
            contrib = np.abs(Z[i]) * imp            # simple explanation: how unusual x how important
            top = np.argsort(contrib)[::-1][:3]
            out.append({"label": lab, "confidence": float(conf[i]), "anomaly": bool(anomalous[i]),
                        "alert": True, "kind": kind, "severity": severity, "score": round(score, 2),
                        "explanation": [f"{self.features[j]}={X.iloc[i, j]:.4g}" for j in top]})
        return out