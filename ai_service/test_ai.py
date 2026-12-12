"""
Pytest Suite for CampusFix AI Service
Tests all 7 categories, priority rules, confidence fallback,
duplicate detection, sentiment analysis, and Flask HTTP routes.
"""

from app import app
from classifier import analyze_sentiment, classify, find_similar


def test_wifi_classification():
    res = classify("Wi-Fi is not working in Lab 3 and we have a practical exam.", "Block A Lab")
    assert res["category"] == "Wi-Fi / Network"
    assert res["department"] == "IT Department"
    assert res["priority"] == "High"
    assert res["needs_manual_routing"] is False
    assert len(res["keywords"]) > 0


def test_ac_classification():
    res = classify("The AC in Room 204 is not cooling properly.", "Block A Classroom")
    assert res["category"] == "AC / Cooling"
    assert res["department"] == "Maintenance"
    assert res["priority"] == "Medium"


def test_projector_classification():
    res = classify("Projector in seminar hall shows no display and microphone is silent.", "Seminar Hall")
    assert res["category"] == "Projector / AV"
    assert res["department"] == "IT Department"
    assert res["priority"] == "High"


def test_cleanliness_classification():
    res = classify("Washrooms near the library block are very dirty and smell bad.", "Library Washroom")
    assert res["category"] == "Cleanliness"
    assert res["department"] == "Administration"


def test_electrical_hazard_classification():
    res = classify("Switchboard in hostel corridor is sparking and exposed wire is dangerous.", "Hostel Block D")
    assert res["category"] == "Electrical"
    assert res["department"] == "Maintenance"
    assert res["priority"] == "High"


def test_furniture_classification():
    res = classify("Chairs and desk are broken in central library.", "Library")
    assert res["category"] == "Furniture"
    assert res["department"] == "Maintenance"


def test_water_plumbing_classification():
    res = classify("Drinking water cooler tap is leaking continuously in hostel.", "Hostel")
    assert res["category"] == "Water / Plumbing"
    assert res["department"] == "Maintenance"
    assert res["priority"] == "High"


def test_vague_or_gibberish_triggers_manual_routing():
    res = classify("asdfghjkl qwerty zxcvbnm", "")
    assert res["category"] == "Other"
    assert res["needs_manual_routing"] is True
    assert res["confidence"] == 0.0


def test_duplicate_detection():
    candidates = [
        {"id": "cmp-001", "text": "Wi-Fi is not working in computer lab 3", "category": "Wi-Fi / Network", "status": "In Progress", "location": "Block A – Computer Lab 3"},
        {"id": "cmp-002", "text": "AC not cooling in classroom 204", "category": "AC / Cooling", "status": "Submitted", "location": "Block A – Classroom 204"},
    ]
    matches = find_similar("Internet wifi not working in computer lab 3", "Block A – Computer Lab 3", candidates)
    assert len(matches) >= 1
    assert matches[0]["id"] == "cmp-001"
    assert matches[0]["similarity"] >= 0.4


def test_sentiment_analysis():
    pos = analyze_sentiment("Fixed quickly and technician was very helpful!", 5)
    assert pos["label"] == "Positive"
    neg = analyze_sentiment("Very slow, still broken and terrible experience", 1)
    assert neg["label"] == "Negative"


def test_flask_endpoints():
    client = app.test_client()
    h = client.get("/health")
    assert h.status_code == 200
    assert h.get_json()["status"] == "ok"

    c = client.post("/classify", json={"text": "Router broken no wifi in hostel", "location": "Hostel"})
    assert c.status_code == 200
    assert c.get_json()["category"] == "Wi-Fi / Network"

    bad = client.post("/classify", json={"text": ""})
    assert bad.status_code == 400

    m = client.get("/metrics")
    assert m.status_code == 200
    assert m.get_json()["test_accuracy"] >= 0.85
