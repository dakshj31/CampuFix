"""
CampusFix ML Training & Evaluation Pipeline
Trains a Scikit-Learn TF-IDF + LogisticRegression classifier,
benchmarks against MultinomialNB on a stratified 80/20 test split,
and exports model.joblib + model_metrics.json.
"""

import inspect
import json
import os
import re
from datetime import datetime, timezone

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

from training_data import CATEGORIES, TRAINING_DATA

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.environ.get("MODEL_PATH", os.path.join(BASE_DIR, "model.joblib"))
METRICS_PATH = os.environ.get("METRICS_PATH", os.path.join(BASE_DIR, "model_metrics.json"))
EXTRA_SAMPLES_PATH = os.path.join(BASE_DIR, "extra_samples.json")

STOPWORDS = {
    "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
    "in", "on", "at", "to", "for", "of", "and", "or", "it", "its", "this",
    "that", "my", "our", "your", "very", "has", "have", "had", "with", "from",
    "please", "kindly", "sir", "madam", "hello", "need", "needs", "getting",
}

SYNONYM_PATTERNS = [
    (r"\bwi-?fi\b|\bwlan\b|\bbroadband\b|\binternet\b", "wifi"),
    (r"\bair\s*condition(er|ing)?\b|\ba\.?c\.?\b", "ac"),
    (r"\bwash\s*room(s)?\b|\brest\s*room(s)?\b|\btoilet(s)?\b|\blavatory\b", "washroom"),
    (r"\bsmart\s*board\b", "smartboard"),
    (r"\bswitch\s*board\b", "switchboard"),
    (r"\belectric(ity|al)?\b", "electric"),
    (r"\bpipe\s*line\b", "pipeline"),
    (r"\bwater\s*cooler\b", "watercooler"),
    (r"\bdust\s*bin(s)?\b", "dustbin"),
    (r"\bnot\s+working\b|\bwont\s+work\b|\bdoesn'?t\s+work\b|\bstopped\s+working\b", "broken"),
]


def normalize_text(text: str) -> str:
    """Clean, normalize campus synonyms, and remove boilerplate stopwords."""
    cleaned = text.lower().strip()
    for pattern, repl in SYNONYM_PATTERNS:
        cleaned = re.sub(pattern, repl, cleaned)
    cleaned = re.sub(r"[^\w\s]", " ", cleaned)
    tokens = [t for t in cleaned.split() if t not in STOPWORDS and len(t) > 1]
    return " ".join(tokens)


def load_extra_samples():
    if not os.path.exists(EXTRA_SAMPLES_PATH):
        return []
    try:
        with open(EXTRA_SAMPLES_PATH, "r", encoding="utf-8") as f:
            items = json.load(f)
        return [(x["text"], x["category"]) for x in items if x.get("text") and x.get("category") in CATEGORIES]
    except Exception:
        return []


def append_extra_samples(extra_samples: list[dict]) -> int:
    existing = []
    if os.path.exists(EXTRA_SAMPLES_PATH):
        try:
            with open(EXTRA_SAMPLES_PATH, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except Exception:
            existing = []

    added = 0
    for item in extra_samples:
        txt = (item.get("text") or "").strip()
        cat = (item.get("category") or "").strip()
        if txt and cat in CATEGORIES:
            existing.append({"text": txt, "category": cat})
            added += 1

    with open(EXTRA_SAMPLES_PATH, "w", encoding="utf-8") as f:
        json.dump(existing, f, indent=2)
    return added


def build_pipeline(clf_name: str = "logreg") -> Pipeline:
    vectorizer = TfidfVectorizer(
        ngram_range=(1, 2),
        sublinear_tf=True,
        min_df=1,
        max_features=3000,
    )
    if clf_name == "nb":
        clf = MultinomialNB(alpha=0.5)
    else:
        lr_params = inspect.signature(LogisticRegression.__init__).parameters
        reg_kw = {"alpha": 0.25} if "alpha" in lr_params else {"C": 4.0}
        clf = LogisticRegression(max_iter=1000, random_state=42, **reg_kw)
    return Pipeline([("tfidf", vectorizer), ("clf", clf)])


def train_and_evaluate():
    extra = load_extra_samples()
    all_data = list(TRAINING_DATA) + extra

    texts_raw = [t for t, _ in all_data]
    labels = [c for _, c in all_data]
    texts = [normalize_text(t) for t in texts_raw]

    X_train, X_test, y_train, y_test = train_test_split(
        texts, labels, test_size=0.2, random_state=42, stratify=labels
    )

    # 1. Logistic Regression (Primary Model)
    lr_pipe = build_pipeline("logreg")
    lr_pipe.fit(X_train, y_train)
    lr_pred = lr_pipe.predict(X_test)
    lr_acc = round(float(accuracy_score(y_test, lr_pred)), 4)
    lr_f1 = round(float(f1_score(y_test, lr_pred, average="macro")), 4)

    # 2. Multinomial Naive Bayes (Benchmark Comparison)
    nb_pipe = build_pipeline("nb")
    nb_pipe.fit(X_train, y_train)
    nb_pred = nb_pipe.predict(X_test)
    nb_acc = round(float(accuracy_score(y_test, nb_pred)), 4)
    nb_f1 = round(float(f1_score(y_test, nb_pred, average="macro")), 4)

    # 5-fold Stratified Cross-Validation on full dataset
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_scores = cross_val_score(build_pipeline("logreg"), texts, labels, cv=cv, scoring="accuracy")

    # Detailed per-category report & confusion matrix
    report = classification_report(y_test, lr_pred, labels=CATEGORIES, output_dict=True, zero_division=0)
    per_category = [
        {
            "category": cat,
            "precision": round(report[cat]["precision"], 3),
            "recall": round(report[cat]["recall"], 3),
            "f1": round(report[cat]["f1-score"], 3),
            "support": int(report[cat]["support"]),
        }
        for cat in CATEGORIES
    ]
    cm = confusion_matrix(y_test, lr_pred, labels=CATEGORIES).tolist()

    # Refit final production model on 100% of dataset
    final_pipe = build_pipeline("logreg")
    final_pipe.fit(texts, labels)
    joblib.dump(final_pipe, MODEL_PATH)

    metrics = {
        "model_type": "TF-IDF (1-2 grams) + Logistic Regression",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "total_samples": len(all_data),
        "base_samples": len(TRAINING_DATA),
        "admin_retrained_samples": len(extra),
        "train_split_count": len(X_train),
        "test_split_count": len(X_test),
        "vocabulary_size": len(final_pipe.named_steps["tfidf"].vocabulary_),
        "test_accuracy": lr_acc,
        "test_macro_f1": lr_f1,
        "cv_5fold_mean": round(float(cv_scores.mean()), 4),
        "cv_5fold_std": round(float(cv_scores.std()), 4),
        "comparison": [
            {"model": "Logistic Regression (Selected)", "accuracy": lr_acc, "macro_f1": lr_f1},
            {"model": "Multinomial Naive Bayes (Baseline)", "accuracy": nb_acc, "macro_f1": nb_f1},
        ],
        "categories": CATEGORIES,
        "per_category": per_category,
        "confusion_matrix": cm,
    }

    with open(METRICS_PATH, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    return final_pipe, metrics


if __name__ == "__main__":
    _, m = train_and_evaluate()
    print(f"Trained {m['model_type']} on {m['total_samples']} samples")
    print(f"Test Accuracy: {m['test_accuracy']*100:.1f}% | 5-Fold CV: {m['cv_5fold_mean']*100:.1f}%")
    print(f"Vocabulary Size: {m['vocabulary_size']} n-grams")
