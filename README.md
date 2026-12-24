# AI-Based SIEM for Security Event Monitoring and Threat Analysis

Capstone Project 2, Sunway University (School of Computing and Artificial Intelligence).
Author: Yap Jacquelyn. Supervisor: Dr Md Humayun Kabir Biswas.

This project implements the AI-based SIEM proposed in Capstone Project 1. It trains and compares
machine learning models on network flow data, wraps the best model in a detector with severity
ranking and explanations, and serves the alerts through a Flask backend and a web dashboard.

## What it does
- Classifies network flows into 7 classes: BENIGN, Bot, BruteForce, DDoS, DoS, PortScan, WebAttack.
- Flags unusual flows with an Isolation Forest trained on benign traffic.
- Scores each alert (Critical, High, Medium, Low) and shows the top 3 features behind it.
- Stores alerts in SQLite and shows them on a dashboard with search and filters.

## Main results (CICIDS2017 test split, 94,406 flows)
- XGBoost: 99.89% accuracy, 0.9893 macro F1, 51 false alarms in 30,000 benign flows.
- Trained on CICIDS2017, the same model detected only 15.5% of attacks in a sample of CSE-CIC-IDS2018.
- 11 of 11 automated tests pass.
See the report for the full results and limitations.

## Project structure
```
data/                CICIDS2017 files (not in Git)
data2018/            CSE-CIC-IDS2018 files (not in Git)
notebooks/           experiments, numbered in the order they were run
src/prep.py          data loading and preprocessing
src/detector.py      classification, anomaly flag, severity and explanations
src/app.py           Flask backend and SQLite alert storage
src/                 dashboard files
tests/               automated requirement tests
artifacts/           saved results (the trained model file is not in Git)
screenshots/         figures used in the report
```

## Setup
Python [3.10.11] was used.
```
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
```
TensorFlow is needed only for `notebooks/10_ann.ipynb`.

## Data (not included in this repository)
- CICIDS2017, the "no-metadata" version, 8 files: [source and link]. Put them in `data/`.
- CSE-CIC-IDS2018, processed CICFlowMeter files: [Kaggle dataset name, author and access date]. Put them in `data2018/`.

## How to reproduce
1. Run `notebooks/07_final_model.ipynb` to train the XGBoost and Isolation Forest models.
   It creates `artifacts/final_model.joblib`.
2. Run `notebooks/08_make_samples.ipynb` to create `artifacts/sample_events.csv`.
3. Start the dashboard from the project root:
   ```
   python -m src.app
   ```
   Open http://127.0.0.1:5000 and click "Simulate 50 events".
4. Run the tests:
   ```
   python -m pytest -v
   ```

## Notebooks
| Notebook | Purpose |
|---|---|
| 01_explore | Data exploration |
| 02_preprocess | Cleaning and preprocessing |
| 03_train_rf | Random Forest baseline and error analysis |
| 04_model_comparison | Five-model comparison |
| 05_pca | PCA test |
| 06_isolation_forest | Anomaly detector and held-out attack families |
| 07_final_model | Final model for the prototype |
| 08_make_samples | Sample events for the demo and tests |
| 09_test_detector | Detector checks |
| 10_ann | Neural network and class-weight variants |
| 11_cross_dataset | CSE-CIC-IDS2018 test and control |

## Limitations
- Benchmark data only. A random split inside one dataset overstates real performance.
- One run, one seed and default settings for every model.
- The dashboard runs on localhost only and is a prototype, not a production system.
- Log collection, live traffic and UEBA were not built.
- Alert explanations are a simple heuristic (how unusual a value is times its importance), not SHAP.

## Ethics
Both datasets are public research data. Any attack simulation must run only in a private lab.