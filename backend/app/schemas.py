from typing import Any, Optional
from pydantic import BaseModel


class ImageQualityReport(BaseModel):
    width: int
    height: int
    mean_brightness: float
    sharpness_score: float
    warnings: list[str]
    passed: bool


class CandidatePrediction(BaseModel):
    class_id: str
    crop: str
    disease: str
    confidence: float
    is_healthy: bool


class TreatmentOptions(BaseModel):
    organic: list[str]
    chemical: list[str]


class DiseaseAdvisory(BaseModel):
    class_id: str
    crop: str
    disease: str
    is_healthy: bool
    pathogen: str
    severity: str
    summary: str
    symptoms: list[str]
    immediate_actions: list[str]
    prevention: list[str]
    treatment_options: TreatmentOptions
    irrigation_advice: str
    fertilizer_advice: str


class PredictionResponse(BaseModel):
    selected_crop: str
    crop_conditioned: bool
    predicted_class: str
    predicted_crop: str
    predicted_disease: str
    is_healthy: bool
    confidence: float
    confidence_level: str  # "high" | "moderate" | "low"
    is_uncertain: bool
    uncertainty_reason: Optional[str] = None
    crop_mismatch_warning: Optional[str] = None
    top_predictions: list[CandidatePrediction]
    image_quality: ImageQualityReport
    advisory: DiseaseAdvisory
    disclaimer: str


class CropRecommendationRequest(BaseModel):
    soil_type: str
    climate: str
    season: str
    water_availability: str


class CropRecommendationResponse(BaseModel):
    recommended_crops: list[dict[str, Any]]
    notes: str
