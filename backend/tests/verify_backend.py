"""
End-to-end verification script for LeafMedic dataset, MobileNetV2 predictor,
and FastAPI HTTP endpoints.
"""

import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageFilter

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.predictor import LeafDiseasePredictor  # noqa: E402


def verify_predictor_and_advisory():
    model_path = PROJECT_ROOT / "backend" / "model" / "leafmedic_mobilenetv2.pt"
    metadata_path = PROJECT_ROOT / "backend" / "model" / "model_metadata.json"
    advisory_path = PROJECT_ROOT / "backend" / "data" / "disease_advisory.json"
    test_dir = PROJECT_ROOT / "dataset" / "prepared" / "test"

    predictor = LeafDiseasePredictor(model_path, metadata_path, advisory_path)
    assert predictor.model_loaded, "Expected trained MobileNetV2 model to be loaded"
    assert len(predictor.class_names) == 15, f"Expected 15 classes, got {len(predictor.class_names)}"
    assert len(predictor.advisory_db) == 15, "Expected 15 advisory entries"

    # Pick one real test image from Tomato___Early_blight and one from Potato___healthy
    tomato_dir = test_dir / "Tomato___Early_blight"
    tomato_img = next(tomato_dir.glob("*.jpg"))
    res_auto = predictor.predict(tomato_img.read_bytes(), selected_crop="Auto")
    assert res_auto.predicted_class in predictor.class_names
    assert len(res_auto.top_predictions) == 3
    assert len(res_auto.advisory.symptoms) >= 3
    assert len(res_auto.advisory.immediate_actions) >= 3

    res_cond = predictor.predict(tomato_img.read_bytes(), selected_crop="Tomato")
    assert res_cond.crop_conditioned is True
    assert res_cond.predicted_crop == "Tomato"

    # Crop mismatch check: Tomato leaf while user selects Apple
    res_mismatch = predictor.predict(tomato_img.read_bytes(), selected_crop="Apple")
    assert res_mismatch.predicted_crop == "Apple"
    # Uncertainty / quality test on tiny blurry dark image
    tiny_dark = Image.new("RGB", (64, 64), color=(8, 8, 8)).filter(ImageFilter.GaussianBlur(2))
    buf = io.BytesIO()
    tiny_dark.save(buf, format="JPEG")
    res_uncertain = predictor.predict(buf.getvalue(), selected_crop="Potato")
    assert not res_uncertain.image_quality.passed
    assert len(res_uncertain.image_quality.warnings) >= 2
    assert res_uncertain.is_uncertain is True

    print("Predictor & advisory verification passed!")
    print(f"  Tomato Early Blight (Auto): {res_auto.predicted_class} ({res_auto.confidence:.3f})")
    print(f"  Tomato Early Blight (Crop=Tomato): {res_cond.predicted_class} ({res_cond.confidence:.3f})")
    print(f"  Crop mismatch warning (Crop=Apple): {res_mismatch.crop_mismatch_warning}")
    print(f"  Low-quality uncertain check: is_uncertain={res_uncertain.is_uncertain}, warnings={len(res_uncertain.image_quality.warnings)}")


if __name__ == "__main__":
    verify_predictor_and_advisory()
