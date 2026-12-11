# LeafMedic — AI-Based Multi-Plant Disease Detection and Advisory System

LeafMedic is a full-stack plant disease detection and advisory web platform combining **React + Vite**, **Firebase Authentication & Cloud Firestore**, **FastAPI**, and a **MobileNetV2** image classification pipeline.

## Supported Crops & 15 Standardized Classes
5 major crops × 3 classes each (Healthy + 2 key diseases = **15 classes**):

- **Apple**: `Apple___Apple_scab`, `Apple___Black_rot`, `Apple___healthy`
- **Corn (Maize)**: `Corn___Common_rust`, `Corn___Northern_Leaf_Blight`, `Corn___healthy`
- **Grape**: `Grape___Black_rot`, `Grape___Esca_(Black_Measles)`, `Grape___healthy`
- **Potato**: `Potato___Early_blight`, `Potato___Late_blight`, `Potato___healthy`
- **Tomato**: `Tomato___Early_blight`, `Tomato___Late_blight`, `Tomato___healthy`

## Key Capabilities
1. **Dataset Consolidation & Quality Pipeline (`ml/prepare_dataset.py`)**
   - Standardizes multi-source folder labels to canonical class IDs.
   - Inspects image integrity, minimum resolution, brightness/exposure, and blur sharpness.
   - Removes exact SHA-256 duplicates and perceptual `dHash` near-duplicates to prevent split leakage.
   - Produces stratified 70% train / 15% validation / 15% test splits plus `dataset/prepared/dataset_report.json`.
2. **MobileNetV2 Training & Evaluation (`ml/train_mobilenetv2.py`)**
   - Transfer learning with ImageNet-pretrained `MobileNetV2`.
   - Evaluates Accuracy, Macro F1, per-class Precision/Recall/F1, and Confusion Matrix.
   - Exports `backend/model/leafmedic_mobilenetv2.pt` and `backend/model/model_metadata.json`.
3. **FastAPI Inference & Advisory Backend (`backend/app/main.py`)**
   - Crop-conditioned softmax prediction (constraining probabilities to the selected crop) + Auto-detect mode.
   - Crop-mismatch warning if the unconditioned top crop strongly disagrees with the user selection.
   - Uncertainty handling using confidence thresholds, margin, normalized entropy, and image quality warnings.
   - Structured advisory database (`backend/data/disease_advisory.json`) covering symptoms, immediate actions, organic & chemical options, prevention, irrigation, and fertilizer guidance.
4. **React + Vite + Firebase Frontend (`src/`)**
   - Firebase Email/Password & Google Authentication (`Login.jsx`, `Register.jsx`).
   - Disease Detection & Advisory Workspace (`DiseaseDetector.jsx`).
   - Cloud Firestore Diagnosis History (`ScanHistory.jsx`) and Farmer Profile (`SmartFarmingTools.jsx`).
   - 15-Class Disease Library & Model Audit Metrics (`DiseaseLibrary.jsx`).

## Quick Start

### 1. Install Frontend & Backend Dependencies
```powershell
npm install
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
```

### 2. Prepare Dataset & Train MobileNetV2
```powershell
backend\.venv\Scripts\python.exe ml\download_plantvillage_subset.py --per-class 40
backend\.venv\Scripts\python.exe ml\prepare_dataset.py --raw-dir dataset\raw --out-dir dataset\prepared
backend\.venv\Scripts\python.exe ml\train_mobilenetv2.py --data-dir dataset\prepared --epochs 8
```

### 3. Run Both Frontend and Backend
```powershell
.\start_leafmedic.ps1
```
Or run in two terminals:
```powershell
# Terminal 1: FastAPI backend (http://127.0.0.1:8000)
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload

# Terminal 2: React + Vite frontend (http://localhost:5173)
npm run dev
```
