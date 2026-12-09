import os
import pandas as pd
import gradio as gr
import uvicorn
from a2wsgi import WSGIMiddleware
from fastapi import FastAPI

from app import (
    app as flask_app,
    extract_features,
    feature_names,
    hard_rule_check,
    model,
    normalize_url,
)


def check_url_ui(url: str) -> str:
    """Predict phishing status for the Gradio UI."""
    if not url or not url.strip():
        return "Masukkan URL terlebih dahulu."

    target_url = normalize_url(url.strip())
    features = extract_features(target_url)
    X = pd.DataFrame([features])[feature_names]

    pred = int(model.predict(X)[0])
    proba = model.predict_proba(X)[0]
    phishing_prob = float(proba[list(model.classes_).index(-1)] * 100)

    if hard_rule_check(target_url, features):
        pred = -1
        phishing_prob = max(phishing_prob, 92.0)

    label = "PHISHING" if pred == -1 else "LEGITIMATE"
    risk = "HIGH" if phishing_prob >= 80 else "MEDIUM" if phishing_prob >= 50 else "LOW"
    return (
        f"URL: {target_url}\n"
        f"Prediction: {label}\n"
        f"Confidence: {phishing_prob:.2f}%\n"
        f"Risk Level: {risk}"
    )


demo = gr.Interface(
    fn=check_url_ui,
    inputs=gr.Textbox(label="URL", placeholder="https://example.com"),
    outputs=gr.Textbox(label="Result"),
    title="Phishing Detector API",
    description="Gradio UI (/ui) + Flask REST API (/predict) for Phishing Detection",
)

api = FastAPI()
api = gr.mount_gradio_app(api, demo, path="/ui")
api.mount("/", WSGIMiddleware(flask_app))


if __name__ == "__main__":
    port = int(os.environ.get("GRADIO_SERVER_PORT") or os.environ.get("PORT") or 7860)
    uvicorn.run(api, host="0.0.0.0", port=port)
