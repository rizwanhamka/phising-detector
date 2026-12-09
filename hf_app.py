import time
import pandas as pd
import gradio as gr
from fastapi import Request
from fastapi.responses import JSONResponse

try:
    import spaces
    gpu_decorator = spaces.GPU
except ImportError:
    def gpu_decorator(fn):
        return fn

from app import (
    app as flask_app,
    extract_features,
    feature_names,
    hard_rule_check,
    model,
    normalize_url,
)


@gpu_decorator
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
    description="Gradio UI + Flask REST API (/predict) for Phishing Detection",
)


if __name__ == "__main__":
    demo.launch(server_name="0.0.0.0", ssr_mode=False, prevent_thread_lock=True)

    fastapi_app = getattr(demo, "app", None) or demo.server.config.app

    @fastapi_app.post("/predict")
    async def predict_proxy(request: Request):
        body = await request.body()
        with flask_app.test_client() as client:
            resp = client.post(
                "/predict",
                data=body,
                content_type=request.headers.get("content-type", "application/json"),
            )
            return JSONResponse(content=resp.get_json(), status_code=resp.status_code)

    try:
        demo.block_thread()
    except Exception:
        pass

    while True:
        time.sleep(3600)
