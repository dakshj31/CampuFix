"""
CampusFix AI Inference Engine
Provides:
1. Supervised ML Classification (Scikit-Learn TF-IDF + LogisticRegression)
2. Explainable AI (XAI) – top contributing keywords from TF-IDF * model weights
3. Context-aware Priority & SLA Estimator
4. Duplicate / Similar Complaint Detector (TF-IDF Cosine Similarity)
5. Feedback Sentiment Analyzer (Negation-aware lexicon + rating fusion)
"""

import json
import os
import re

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from train import METRICS_PATH, MODEL_PATH, normalize_text, train_and_evaluate
from training_data import DEPARTMENT_MAP

CONFIDENCE_THRESHOLD = float(os.environ.get("CONFIDENCE_THRESHOLD", "0.30"))

HIGH_URGENCY_KEYWORDS = [
    "exam", "practical", "urgent", "immediately", "dangerous", "hazard",
    "sparking", "sparks", "short circuit", "exposed wire", "live wire",
    "fire", "smoke", "burnt", "flood", "flooding", "burst", "no power",
    "no water", "emergency", "critical", "completely broken", "cannot proceed",
    "overflowing", "leaking",
]

LOW_URGENCY_KEYWORDS = [
    "minor", "small", "slightly", "cosmetic", "suggestion", "request",
    "loose", "creaking", "flickering", "little", "dim",
]

CRITICAL_LOCATIONS = ["lab", "seminar", "lecture", "exam", "auditorium", "library"]

POSITIVE_WORDS = {
    "good", "great", "excellent", "fast", "quick", "quickly", "helpful",
    "clean", "fixed", "resolved", "awesome", "nice", "satisfied", "polite",
    "responsive", "prompt", "smooth", "thanks", "thank", "amazing", "best",
    "sturdy", "working", "happy",
}

NEGATIVE_WORDS = {
    "bad", "poor", "slow", "terrible", "worst", "rude", "broken", "ignored",
    "delayed", "late", "still", "dirty", "unhelpful", "useless", "awful",
    "horrible", "disappointed", "waste", "never", "pathetic", "horrendous",
}

NEGATIONS = {"not", "no", "never", "hardly", "barely", "didn't", "didnt", "wasn't", "wasnt"}

_MODEL = None
_METRICS = None


def get_model():
    global _MODEL, _METRICS
    if _MODEL is None:
        if not os.path.exists(MODEL_PATH) or not os.path.exists(METRICS_PATH):
            _MODEL, _METRICS = train_and_evaluate()
        else:
            _MODEL = joblib.load(MODEL_PATH)
            with open(METRICS_PATH, "r", encoding="utf-8") as f:
                _METRICS = json.load(f)
    return _MODEL


def reload_model():
    global _MODEL, _METRICS
    _MODEL, _METRICS = train_and_evaluate()
    return _METRICS


def get_metrics():
    get_model()
    if _METRICS is None and os.path.exists(METRICS_PATH):
        with open(METRICS_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return _METRICS


def _extract_explainable_keywords(pipeline, norm_text: str, class_idx: int, top_k: int = 4) -> list[str]:
    """Return top n-grams in the input that positively contributed to the predicted class."""
    tfidf = pipeline.named_steps["tfidf"]
    clf = pipeline.named_steps["clf"]
    vec = tfidf.transform([norm_text])
    if vec.nnz == 0:
        return []

    feature_names = tfidf.get_feature_names_out()
    weights = clf.coef_[class_idx]
    contributions = []
    for idx, val in zip(vec.indices, vec.data):
        score = float(val * weights[idx])
        if score > 0:
            contributions.append((feature_names[idx], score))

    contributions.sort(key=lambda x: x[1], reverse=True)
    return [word for word, _ in contributions[:top_k]]


def _detect_priority(text: str, location: str, category: str) -> tuple[str, str, str]:
    """Determine priority (High/Medium/Low), reason, and SLA estimate."""
    full_text = f"{text} {location}".lower()
    loc_lower = location.lower()

    matched_high = [kw for kw in HIGH_URGENCY_KEYWORDS if kw in full_text]
    if matched_high:
        return (
            "High",
            f"Urgency signal detected ('{matched_high[0]}')",
            "1–3 hours (High Priority)",
        )

    if category in ("Electrical", "Water / Plumbing"):
        return (
            "High",
            f"{category} issues carry campus safety/resource risk",
            "2–4 hours (High Priority)",
        )

    if any(loc_kw in loc_lower for loc_kw in CRITICAL_LOCATIONS) and category in ("Wi-Fi / Network", "Projector / AV"):
        return (
            "High",
            f"Academic continuity impact in {location}",
            "1–3 hours (High Priority)",
        )

    matched_low = [kw for kw in LOW_URGENCY_KEYWORDS if kw in full_text]
    if matched_low:
        return (
            "Low",
            f"Low-severity indicator ('{matched_low[0]}')",
            "24–48 hours (Low Priority)",
        )

    return (
        "Medium",
        "Standard priority based on issue category and location",
        "4–12 hours (Medium Priority)",
    )


def classify(text: str, location: str = "") -> dict:
    """Classify a campus complaint into category, priority, department + XAI insights."""
    norm = normalize_text(text)
    if not norm:
        return {
            "category": "Other",
            "priority": "Medium",
            "department": "Administration",
            "confidence": 0.0,
            "needs_manual_routing": True,
            "keywords": [],
            "top_predictions": [],
            "priority_reason": "Empty or non-descriptive text — requires manual review",
            "estimated_resolution": "Pending manual triage",
        }

    pipeline = get_model()
    tfidf = pipeline.named_steps["tfidf"]
    vec = tfidf.transform([norm])

    # Out-of-vocabulary check: avoid guessing when zero known words exist
    if vec.nnz == 0:
        priority, reason, eta = _detect_priority(text, location, "Other")
        return {
            "category": "Other",
            "priority": priority,
            "department": "Administration",
            "confidence": 0.0,
            "needs_manual_routing": True,
            "keywords": [],
            "top_predictions": [],
            "priority_reason": "Unrecognized terms — flagged for human routing",
            "estimated_resolution": eta,
        }

    probs = pipeline.predict_proba([norm])[0]
    classes = pipeline.classes_
    ranked_indices = np.argsort(probs)[::-1]

    best_idx = int(ranked_indices[0])
    best_cat = str(classes[best_idx])
    best_conf = round(float(probs[best_idx]), 2)

    top_predictions = [
        {"category": str(classes[i]), "confidence": round(float(probs[i]), 2)}
        for i in ranked_indices[:3]
    ]

    needs_manual = best_conf < CONFIDENCE_THRESHOLD
    final_cat = "Other" if needs_manual else best_cat
    keywords = _extract_explainable_keywords(pipeline, norm, best_idx, top_k=4)
    priority, priority_reason, eta = _detect_priority(text, location, final_cat)

    return {
        "category": final_cat,
        "priority": priority,
        "department": DEPARTMENT_MAP.get(final_cat, "Administration"),
        "confidence": best_conf,
        "needs_manual_routing": needs_manual,
        "keywords": keywords,
        "top_predictions": top_predictions,
        "priority_reason": priority_reason if not needs_manual else "Low AI confidence — pending admin review",
        "estimated_resolution": eta if not needs_manual else "Pending manual triage",
    }


def find_similar(text: str, location: str = "", candidates: list[dict] = None, threshold: float = 0.35) -> list[dict]:
    """Detect potential duplicate/similar open complaints via TF-IDF cosine similarity."""
    if not candidates:
        return []

    query_norm = normalize_text(text)
    if not query_norm:
        return []

    cand_norms = [normalize_text(c.get("text", "")) for c in candidates]
    corpus = [query_norm] + cand_norms

    vec = TfidfVectorizer(ngram_range=(1, 2))
    matrix = vec.fit_transform(corpus)
    sims = cosine_similarity(matrix[0:1], matrix[1:]).flatten()

    matches = []
    loc_lower = (location or "").lower().strip()
    for idx, sim in enumerate(sims):
        c = candidates[idx]
        score = float(sim)
        # Small contextual boost if reported in the exact same location
        if loc_lower and loc_lower == (c.get("location") or "").lower().strip() and score >= 0.22:
            score = min(1.0, score + 0.15)

        if score >= threshold:
            matches.append({
                "id": c.get("id"),
                "text": c.get("text"),
                "category": c.get("category"),
                "status": c.get("status"),
                "location": c.get("location"),
                "similarity": round(score, 2),
            })

    matches.sort(key=lambda m: m["similarity"], reverse=True)
    return matches[:3]


def analyze_sentiment(text: str, rating: int | None = None) -> dict:
    """Negation-aware sentiment analyzer fused with numeric star rating."""
    tokens = re.findall(r"[a-z']+", (text or "").lower())
    pos_hits = 0
    neg_hits = 0
    for i, tok in enumerate(tokens):
        negated = i > 0 and tokens[i - 1] in NEGATIONS
        if tok in POSITIVE_WORDS:
            if negated:
                neg_hits += 1
            else:
                pos_hits += 1
        elif tok in NEGATIVE_WORDS:
            if negated:
                pos_hits += 1
            else:
                neg_hits += 1

    text_score = 0.0
    if pos_hits + neg_hits > 0:
        text_score = (pos_hits - neg_hits) / (pos_hits + neg_hits)

    if rating is not None:
        rating_score = (float(rating) - 3.0) / 2.0  # maps 1..5 -> -1.0..+1.0
        combined = round((0.6 * text_score + 0.4 * rating_score) if tokens else rating_score, 2)
    else:
        combined = round(text_score, 2)

    if combined >= 0.2:
        label = "Positive"
    elif combined <= -0.2:
        label = "Negative"
    else:
        label = "Neutral"

    return {"label": label, "score": combined}
