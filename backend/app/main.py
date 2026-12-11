import json
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .predictor import LeafDiseasePredictor
from .schemas import CropRecommendationRequest, CropRecommendationResponse, PredictionResponse

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent

MODEL_PATH = BASE_DIR / "model" / "leafmedic_mobilenetv2.pt"
METADATA_PATH = BASE_DIR / "model" / "model_metadata.json"
ADVISORY_PATH = BASE_DIR / "data" / "disease_advisory.json"
DATASET_REPORT_PATH = PROJECT_ROOT / "dataset" / "prepared" / "dataset_report.json"

app = FastAPI(
    title="LeafMedic AI API",
    description="AI-Based Multi-Plant Disease Detection and Advisory Backend (FastAPI + MobileNetV2)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

predictor = LeafDiseasePredictor(
    model_path=MODEL_PATH,
    metadata_path=METADATA_PATH,
    advisory_path=ADVISORY_PATH,
)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "LeafMedic AI Backend",
        "model_loaded": predictor.model_loaded,
        "architecture": predictor.metadata.get("architecture", "MobileNetV2"),
        "num_classes": len(predictor.class_names),
        "supported_crops": sorted(predictor.crop_to_indices.keys()),
        "test_accuracy": predictor.metadata.get("test_accuracy"),
        "macro_f1": predictor.metadata.get("macro_f1"),
    }


@app.get("/api/crops")
def list_supported_crops():
    crops = []
    for crop_name in sorted(predictor.crop_to_indices.keys()):
        indices = predictor.crop_to_indices[crop_name]
        classes = []
        for idx in indices:
            cls_id = predictor.class_names[idx]
            info = predictor.advisory_db[cls_id]
            classes.append(
                {
                    "class_id": cls_id,
                    "disease": info["disease"],
                    "is_healthy": info["is_healthy"],
                    "severity": info["severity"],
                }
            )
        crops.append(
            {
                "crop": crop_name,
                "class_count": len(classes),
                "classes": classes,
            }
        )
    return {
        "total_crops": len(crops),
        "total_classes": len(predictor.class_names),
        "crops": crops,
    }


@app.get("/api/diseases")
def list_diseases(crop: Optional[str] = None):
    items = list(predictor.advisory_db.values())
    if crop and crop.lower() not in {"all", "auto", ""}:
        items = [it for it in items if it["crop"].lower() == crop.lower()]
    return {"count": len(items), "diseases": items}


@app.get("/api/diseases/{class_id}")
def get_disease_detail(class_id: str):
    if class_id not in predictor.advisory_db:
        raise HTTPException(status_code=404, detail=f"Disease class '{class_id}' not found.")
    return predictor.advisory_db[class_id]


@app.get("/api/model-metrics")
def get_model_metrics():
    dataset_report = (
        json.loads(DATASET_REPORT_PATH.read_text(encoding="utf-8"))
        if DATASET_REPORT_PATH.exists()
        else None
    )
    return {
        "model_loaded": predictor.model_loaded,
        "model_metadata": predictor.metadata,
        "dataset_report": dataset_report,
    }


@app.post("/api/predict", response_model=PredictionResponse)
async def predict_leaf_disease(
    file: UploadFile = File(...),
    crop: Optional[str] = Form("Auto"),
):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Please upload a valid image file (JPG, PNG, WEBP).")

    contents = await file.read()
    if not contents or len(contents) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image file is empty or exceeds 15 MB limit.")

    try:
        return predictor.predict(image_bytes=contents, selected_crop=crop)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/recommend-crop", response_model=CropRecommendationResponse)
def recommend_crop(payload: CropRecommendationRequest):
    catalog = [
        {
            "crop": "Tomato",
            "ideal_soil": ["Loamy", "Sandy Loam", "Clay Loam"],
            "ideal_climate": ["Warm", "Moderate"],
            "ideal_season": ["Summer", "Spring", "Rabi"],
            "water_need": "Moderate",
            "tip": "Stake vines early and use drip irrigation to reduce Early & Late Blight risk.",
        },
        {
            "crop": "Potato",
            "ideal_soil": ["Sandy Loam", "Loamy"],
            "ideal_climate": ["Cool", "Moderate"],
            "ideal_season": ["Rabi", "Winter", "Spring"],
            "water_need": "Moderate",
            "tip": "Use certified blight-free seed tubers and hill ridges properly.",
        },
        {
            "crop": "Corn (Maize)",
            "ideal_soil": ["Loamy", "Clay Loam", "Alluvial"],
            "ideal_climate": ["Warm", "Humid", "Moderate"],
            "ideal_season": ["Kharif", "Summer", "Monsoon"],
            "water_need": "Moderate to High",
            "tip": "Choose rust- and blight-resistant hybrids and split-apply nitrogen.",
        },
        {
            "crop": "Grape",
            "ideal_soil": ["Sandy Loam", "Well-Drained Loam", "Gravelly"],
            "ideal_climate": ["Warm", "Dry", "Moderate"],
            "ideal_season": ["Perennial", "Spring", "Summer"],
            "water_need": "Low to Moderate",
            "tip": "Train on open trellises and sanitize pruning cuts to prevent Black Rot & Esca.",
        },
        {
            "crop": "Apple",
            "ideal_soil": ["Loamy", "Well-Drained Loam"],
            "ideal_climate": ["Cool", "Temperate"],
            "ideal_season": ["Perennial", "Winter", "Spring"],
            "water_need": "Moderate",
            "tip": "Prune for open canopy airflow and clear fallen autumn leaves to prevent Apple Scab.",
        },
    ]

    scored = []
    for item in catalog:
        score = 50
        reasons = []
        if any(s.lower() in payload.soil_type.lower() for s in item["ideal_soil"]):
            score += 20
            reasons.append(f"Matches {payload.soil_type} soil")
        if any(c.lower() in payload.climate.lower() for c in item["ideal_climate"]):
            score += 15
            reasons.append(f"Suited for {payload.climate} climate")
        if any(sn.lower() in payload.season.lower() for sn in item["ideal_season"]):
            score += 10
            reasons.append(f"Fits {payload.season} season")
        if payload.water_availability.lower() in item["water_need"].lower():
            score += 5
            reasons.append("Matches water availability")

        scored.append(
            {
                "crop": item["crop"],
                "suitability_score": min(score, 98),
                "reasons": reasons or ["General adaptability with proper irrigation"],
                "management_tip": item["tip"],
            }
        )

    scored.sort(key=lambda x: x["suitability_score"], reverse=True)
    return CropRecommendationResponse(
        recommended_crops=scored[:3],
        notes="Recommendations are aligned with the 5 supported LeafMedic diagnostic crops.",
    )
