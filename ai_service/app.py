"""
CampusFix AI Service - Flask API
Exposes the Scikit-Learn NLP classifier, duplicate detector,
sentiment analyzer, model metrics, and human-in-the-loop retraining endpoints.
"""

import logging
import os

from flask import Flask, jsonify, request
from flask_cors import CORS

from classifier import analyze_sentiment, classify, find_similar, get_metrics, get_model, reload_model
from train import append_extra_samples

app = Flask(__name__)
CORS(app)
logging.basicConfig(level=logging.INFO)

# Pre-train / load Scikit-Learn model at startup
get_model()


@app.route("/health", methods=["GET"])
def health():
    metrics = get_metrics() or {}
    return jsonify({
        "status": "ok",
        "service": "CampusFix AI Classifier",
        "model_type": metrics.get("model_type", "TF-IDF + LogisticRegression"),
        "test_accuracy": metrics.get("test_accuracy"),
    })


@app.route("/classify", methods=["POST"])
def classify_complaint():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400

    text = (data.get("text") or "").strip()
    location = (data.get("location") or "").strip()

    if not text:
        return jsonify({"error": "text field is required"}), 400
    if len(text) > 2000:
        return jsonify({"error": "text too long (max 2000 chars)"}), 400

    result = classify(text, location)
    logging.info("Classified: %r -> %s (%s, conf=%.2f)", text[:60], result["category"], result["priority"], result["confidence"])
    return jsonify(result)


@app.route("/similar", methods=["POST"])
def similar_complaints():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400

    text = (data.get("text") or "").strip()
    location = (data.get("location") or "").strip()
    candidates = data.get("candidates") or []

    if not text:
        return jsonify({"matches": []})

    matches = find_similar(text, location, candidates)
    return jsonify({"matches": matches})


@app.route("/sentiment", methods=["POST"])
def sentiment():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400

    text = (data.get("text") or "").strip()
    rating = data.get("rating")
    result = analyze_sentiment(text, rating)
    return jsonify(result)


@app.route("/metrics", methods=["GET"])
def metrics():
    return jsonify(get_metrics() or {})


@app.route("/retrain", methods=["POST"])
def retrain():
    data = request.get_json(silent=True) or {}
    extra_samples = data.get("extra_samples") or []
    added = append_extra_samples(extra_samples) if extra_samples else 0
    new_metrics = reload_model()
    logging.info("Model retrained (+%d admin corrections). New accuracy: %.3f", added, new_metrics.get("test_accuracy", 0))
    return jsonify({
        "status": "retrained",
        "added_samples": added,
        "metrics": new_metrics,
    })


if __name__ == "__main__":
    port = int(os.environ.get("AI_PORT", "5001"))
    app.run(host="0.0.0.0", port=port, debug=False)
