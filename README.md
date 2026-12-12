# CampusFix – AI-Powered College Complaint & Service Management App

**Team:** CampusFix | KIET University | MCA – AI Fundamentals & Python Programming  
**Members:** Ayush Malik (Lead), Dhruv Kumar Singh, Daksh Joshi, Honey Choudhary

---

## 🏗 Architecture

```
campusfix/
├── frontend/        → React 18 SPA (port 3000)
├── backend/         → Node.js + Express + Persistent SQLite DB (port 4000)
└── ai_service/      → Python Flask + Scikit-Learn ML Service (port 5001)
```

---

## 🤖 AI / ML Capabilities

1. **Supervised NLP Classifier (`train.py`, `classifier.py`)**:
   - Trained on 245 labeled campus complaints across 7 categories using **TF-IDF (1–2 grams)** + **Logistic Regression** (benchmarked against Multinomial Naive Bayes).
   - Held-out 80/20 test accuracy: **91.8%** | 5-Fold Cross-Validation: **91.8%**.
2. **Explainable AI (XAI)**: Extracts the exact top TF-IDF n-grams driving each classification.
3. **Live AI Copilot Preview**: Real-time analysis while typing before submission.
4. **Duplicate Complaint Detection**: TF-IDF Cosine Similarity against open tickets.
5. **Context-Aware Priority & SLA Engine**: Detects urgency words (`exam`, `sparking`, `leakage`, `burst`), critical locations, and safety categories.
6. **AI Feedback Sentiment Analysis**: Negation-aware sentiment scoring (`Positive` / `Neutral` / `Negative`) on student reviews.
7. **Human-in-the-Loop Retraining**: Admin category corrections are logged in SQLite and fed back into the ML pipeline via **AI Model Lab**.
8. **Confidence Fallback**: Low-confidence or unrecognized text automatically sets `needs_manual_routing = true`.

---

## 🚀 Quick Start

Double-click **`START.bat`**, or run manually:

```bash
# Terminal 1: Python AI Service
cd ai_service
pip install -r requirements.txt
python train.py
python app.py

# Terminal 2: Node.js Backend
cd backend
npm install
node index.js

# Terminal 3: React Frontend
cd frontend
npm install
npm start
```

Open **https://campusfix-web-50ju.onrender.com/login**

---

## 🔑 Demo Accounts

| Role | Email | Password |
|---|---|---|
| 🧑‍🎓 Student | `student@kiet.edu` | `student123` |
| 👩‍🏫 Faculty | `faculty@kiet.edu` | `faculty123` |
| 💻 IT Staff | `staff@kiet.edu` | `staff123` |
| 🔧 Maintenance Staff | `maintenance@kiet.edu` | `staff123` |
| 🛡 Admin | `admin@kiet.edu` | `admin123` |

---

## 🧪 Running Automated Tests

```bash
# Python AI tests
cd ai_service && pytest -v

# Backend API & workflow tests
cd backend && npm test

# Frontend production build check
cd frontend && npm run build
```
