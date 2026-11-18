import glob, gc
import numpy as np, pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

def family(label):
    s = str(label).strip().lower()
    if "attempted" in s: return "DROP"
    if s == "benign": return "BENIGN"
    if "web attack" in s: return "WebAttack"
    if "patator" in s: return "BruteForce"
    if "ddos" in s: return "DDoS"
    if "dos" in s: return "DoS"
    if "portscan" in s.replace(" ", ""): return "PortScan"
    if "bot" in s: return "Bot"
    return "Other"

def load_prepared(data_glob="../data/*", cap=100_000, seed=42):
    dfs = []
    for f in sorted(glob.glob(data_glob)):
        d = pd.read_parquet(f) if f.endswith(".parquet") else pd.read_csv(f, low_memory=False)
        d.columns = d.columns.str.strip()
        num = d.select_dtypes("number").columns
        d[num] = d[num].astype("float32")
        dfs.append(d)
    df = pd.concat(dfs, ignore_index=True)
    del dfs; gc.collect()
    label_col = [c for c in df.columns if c.lower() == "label"][0]
    df = df.rename(columns={label_col: "Label"})
    df.replace([np.inf, -np.inf], np.nan, inplace=True)
    df.dropna(inplace=True)
    df.drop_duplicates(inplace=True)
    df["Family"] = df["Label"].apply(family)
    df = df[~df["Family"].isin(["DROP", "Other"])]
    df = pd.concat([g.sample(min(len(g), cap), random_state=seed)
                    for _, g in df.groupby("Family")], ignore_index=True)
    drop_cols = [c for c in df.columns if "timestamp" in c.lower() or c in ("Label", "Family")]
    X = df.drop(columns=drop_cols).select_dtypes("number")
    X = X.loc[:, X.nunique() > 1]
    y = df["Family"]
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.3, stratify=y, random_state=seed)
    scaler = StandardScaler().fit(X_train)
    return (X_train, X_test, y_train, y_test,
            scaler.transform(X_train), scaler.transform(X_test), scaler, list(X.columns))