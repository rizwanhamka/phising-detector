import os
import time
import urllib.request
import warnings

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    classification_report,
    f1_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_validate, train_test_split
from sklearn.tree import DecisionTreeClassifier

warnings.filterwarnings("ignore")

DATA_URL = "https://archive.ics.uci.edu/static/public/327/data.csv"
DATASET_CACHE = "phishing_dataset.csv"
MODEL_PATH = "model.pkl"
FEATURES_PATH = "features.pkl"


def load_dataset(cache_path: str = DATASET_CACHE, url: str = DATA_URL) -> pd.DataFrame:
    """Load phishing dataset from local cache, downloading from UCI if missing."""
    if not os.path.exists(cache_path):
        print(f"Downloading dataset from {url} -> {cache_path}...")
        urllib.request.urlretrieve(url, cache_path)
    df = pd.read_csv(cache_path)
    return df.dropna()


def build_model() -> HistGradientBoostingClassifier:
    """Build production-optimized classifier with calibrated native probabilities and fast inference."""
    return HistGradientBoostingClassifier(
        max_iter=250,
        learning_rate=0.06,
        max_leaf_nodes=63,
        random_state=42,
    )


def evaluate_model(X: pd.DataFrame, y: pd.Series) -> None:
    """Compare notebook baseline (DecisionTree) vs deployment model and run 5-fold CV."""
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        stratify=y,
        random_state=42,
    )
    y_test_bin = (y_test == -1).astype(int)

    baseline = DecisionTreeClassifier(random_state=0).fit(X_train, y_train)
    base_pred = baseline.predict(X_test)
    base_idx = list(baseline.classes_).index(-1)
    base_prob = baseline.predict_proba(X_test)[:, base_idx]

    deploy_eval = build_model().fit(X_train, y_train)
    dep_pred = deploy_eval.predict(X_test)
    dep_idx = list(deploy_eval.classes_).index(-1)
    dep_prob = deploy_eval.predict_proba(X_test)[:, dep_idx]

    print("\n--- Holdout 80/20 (Stratified) Comparison ---")
    print(
        f"Baseline DecisionTree : Acc={accuracy_score(y_test, base_pred):.4f} | "
        f"F1={f1_score(y_test, base_pred):.4f} | "
        f"AUC={roc_auc_score(y_test_bin, base_prob):.5f} | "
        f"Brier={brier_score_loss(y_test_bin, base_prob):.5f}"
    )
    print(
        f"Deploy HistGradientBoost: Acc={accuracy_score(y_test, dep_pred):.4f} | "
        f"F1={f1_score(y_test, dep_pred):.4f} | "
        f"AUC={roc_auc_score(y_test_bin, dep_prob):.5f} | "
        f"Brier={brier_score_loss(y_test_bin, dep_prob):.5f}"
    )

    print("\nClassification Report (Deploy Model):")
    print(classification_report(y_test, dep_pred, zero_division=0))

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_res = cross_validate(
        build_model(),
        X,
        y,
        cv=cv,
        scoring=("accuracy", "f1", "roc_auc"),
        n_jobs=-1,
    )
    print("--- 5-Fold Stratified Cross-Validation ---")
    print(f"CV Accuracy : {cv_res['test_accuracy'].mean():.4f} +/- {cv_res['test_accuracy'].std():.4f}")
    print(f"CV F1 Score : {cv_res['test_f1'].mean():.4f} +/- {cv_res['test_f1'].std():.4f}")
    print(f"CV ROC-AUC  : {cv_res['test_roc_auc'].mean():.5f} +/- {cv_res['test_roc_auc'].std():.5f}")


def verify_deployment_contract(X_sample: pd.DataFrame, feature_names: list[str]) -> None:
    """Verify serialized artifacts load quickly and match app.py expectations."""
    t0 = time.perf_counter()
    loaded_model = joblib.load(MODEL_PATH)
    loaded_features = joblib.load(FEATURES_PATH)
    load_ms = (time.perf_counter() - t0) * 1000

    assert loaded_features == feature_names, "Feature order mismatch!"
    classes = list(loaded_model.classes_)
    assert -1 in classes and 1 in classes, f"Unexpected classes: {classes}"

    sample = X_sample[loaded_features]
    _ = loaded_model.predict_proba(sample)

    t1 = time.perf_counter()
    for _ in range(20):
        pred = int(loaded_model.predict(sample)[0])
        proba = loaded_model.predict_proba(sample)[0]
    inf_ms = ((time.perf_counter() - t1) / 20) * 1000

    size_kb = os.path.getsize(MODEL_PATH) / 1024
    print("\n--- Deployment Verification ---")
    print(f"sklearn version    : {sklearn.__version__}")
    print(f"model.pkl size     : {size_kb:.1f} KB ({os.path.getsize(MODEL_PATH)} bytes)")
    print(f"features.pkl size  : {os.path.getsize(FEATURES_PATH)} bytes ({len(loaded_features)} features)")
    print(f"Cold-start load    : {load_ms:.1f} ms")
    print(f"Single-URL latency : {inf_ms:.1f} ms")
    print(f"Classes            : {classes}")
    print(f"Sample pred/proba  : {pred} / {[round(float(p), 4) for p in proba]}")


if __name__ == "__main__":
    print("=" * 64)
    print("DEPLOYMENT-GRADE PHISHING DETECTOR TRAINING")
    print("=" * 64)

    print("\n[1/4] Loading dataset...")
    df = load_dataset()
    X = df.drop(["result"], axis=1)
    y = df["result"]
    feature_names = list(X.columns)

    print(f"Shape: {df.shape} | Features: {len(feature_names)} | Labels: {sorted(y.unique().tolist())}")

    print("\n[2/4] Evaluating generalization & calibration...")
    evaluate_model(X, y)

    print("\n[3/4] Training final model on full dataset & saving compressed artifacts...")
    final_model = build_model().fit(X, y)
    joblib.dump(final_model, MODEL_PATH, compress=3)
    joblib.dump(feature_names, FEATURES_PATH)

    print("\n[4/4] Verifying deployment contract...")
    verify_deployment_contract(X.iloc[[0]], feature_names)
    print("\nDONE")
