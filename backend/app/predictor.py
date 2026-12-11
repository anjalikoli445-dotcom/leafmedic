import io
import json
import math
from pathlib import Path
from typing import Optional

import numpy as np
import torch
import torch.nn as nn
from PIL import Image, ImageOps
from torchvision import models, transforms

from .schemas import (
    CandidatePrediction,
    DiseaseAdvisory,
    ImageQualityReport,
    PredictionResponse,
    TreatmentOptions,
)


def compute_sharpness_score(gray_arr: np.ndarray) -> float:
    arr = gray_arr.astype(np.float32)
    if arr.shape[0] < 3 or arr.shape[1] < 3:
        return 0.0
    lap = (
        arr[:-2, 1:-1]
        + arr[2:, 1:-1]
        + arr[1:-1, :-2]
        + arr[1:-1, 2:]
        - 4.0 * arr[1:-1, 1:-1]
    )
    return float(np.var(lap))


def build_mobilenetv2(num_classes: int) -> nn.Module:
    model = models.mobilenet_v2(weights=None)
    in_features = model.classifier[1].in_features
    model.classifier = nn.Sequential(
        nn.Dropout(p=0.25),
        nn.Linear(in_features, num_classes),
    )
    return model


class LeafDiseasePredictor:
    def __init__(
        self,
        model_path: Path,
        metadata_path: Path,
        advisory_path: Path,
    ) -> None:
        self.model_path = model_path
        self.metadata_path = metadata_path
        self.advisory_path = advisory_path

        self.advisory_db: dict = json.loads(advisory_path.read_text(encoding="utf-8"))
        self.metadata: dict = (
            json.loads(metadata_path.read_text(encoding="utf-8"))
            if metadata_path.exists()
            else {}
        )
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model: Optional[nn.Module] = None
        self.class_names: list[str] = list(self.advisory_db.keys())
        self.image_size = 224
        self.mean = [0.485, 0.456, 0.406]
        self.std = [0.229, 0.224, 0.225]
        self.crop_to_indices: dict[str, list[int]] = {}
        self.model_loaded = False

        self.load_model()

    def load_model(self) -> None:
        if not self.model_path.exists():
            self.model_loaded = False
            self._build_crop_index_map()
            return

        ckpt = torch.load(self.model_path, map_location=self.device, weights_only=False)
        self.class_names = ckpt["class_names"]
        self.image_size = int(ckpt.get("image_size", 224))
        self.mean = ckpt.get("mean", self.mean)
        self.std = ckpt.get("std", self.std)

        model = build_mobilenetv2(num_classes=len(self.class_names))
        model.load_state_dict(ckpt["state_dict"])
        model.to(self.device)
        model.eval()
        self.model = model
        self.model_loaded = True
        self._build_crop_index_map()

    def _build_crop_index_map(self) -> None:
        self.crop_to_indices = {}
        for idx, cls_id in enumerate(self.class_names):
            crop = self.advisory_db.get(cls_id, {}).get("crop", cls_id.split("___")[0])
            self.crop_to_indices.setdefault(crop, []).append(idx)

    def _transform(self, image: Image.Image) -> torch.Tensor:
        tf = transforms.Compose(
            [
                transforms.Resize((self.image_size, self.image_size)),
                transforms.ToTensor(),
                transforms.Normalize(self.mean, self.std),
            ]
        )
        return tf(image).unsqueeze(0).to(self.device)

    def analyze_image_quality(self, image: Image.Image) -> ImageQualityReport:
        w, h = image.size
        gray = np.asarray(image.convert("L"), dtype=np.float32)
        mean_brightness = float(np.mean(gray))
        sharpness = compute_sharpness_score(gray)

        warnings: list[str] = []
        if min(w, h) < 128:
            warnings.append(
                f"Low image resolution ({w}x{h}px). Capture a closer photo (>= 224x224px)."
            )
        if mean_brightness < 35.0:
            warnings.append("Image appears too dark. Retake in bright, indirect daylight.")
        elif mean_brightness > 235.0:
            warnings.append("Image appears overexposed. Avoid harsh direct glare on the leaf.")
        if sharpness < 15.0:
            warnings.append("Image appears blurry. Hold steady and focus clearly on a single leaf.")

        return ImageQualityReport(
            width=w,
            height=h,
            mean_brightness=round(mean_brightness, 2),
            sharpness_score=round(sharpness, 2),
            warnings=warnings,
            passed=len(warnings) == 0,
        )

    def _format_advisory(self, class_id: str) -> DiseaseAdvisory:
        raw = self.advisory_db[class_id]
        return DiseaseAdvisory(
            class_id=raw["class_id"],
            crop=raw["crop"],
            disease=raw["disease"],
            is_healthy=raw["is_healthy"],
            pathogen=raw["pathogen"],
            severity=raw["severity"],
            summary=raw["summary"],
            symptoms=raw["symptoms"],
            immediate_actions=raw["immediate_actions"],
            prevention=raw["prevention"],
            treatment_options=TreatmentOptions(**raw["treatment_options"]),
            irrigation_advice=raw["irrigation_advice"],
            fertilizer_advice=raw["fertilizer_advice"],
        )

    @torch.no_grad()
    def predict(self, image_bytes: bytes, selected_crop: Optional[str] = None) -> PredictionResponse:
        if not self.model_loaded or self.model is None:
            raise RuntimeError(
                "Trained MobileNetV2 model not found. Run ml/train_mobilenetv2.py first."
            )

        try:
            image = Image.open(io.BytesIO(image_bytes))
            image = ImageOps.exif_transpose(image).convert("RGB")
        except Exception as exc:
            raise ValueError(f"Unable to decode uploaded image: {exc}") from exc

        quality = self.analyze_image_quality(image)
        tensor = self._transform(image)
        logits = self.model(tensor).squeeze(0)  # shape: [num_classes]

        global_probs = torch.softmax(logits, dim=0)
        global_top_idx = int(torch.argmax(global_probs).item())
        global_top_class = self.class_names[global_top_idx]
        global_top_crop = self.advisory_db[global_top_class]["crop"]
        global_top_conf = float(global_probs[global_top_idx].item())

        normalized_crop = (selected_crop or "Auto").strip()
        crop_conditioned = (
            normalized_crop.lower() not in {"", "auto", "all"}
            and normalized_crop in self.crop_to_indices
        )

        crop_mismatch_warning = None
        if crop_conditioned:
            valid_indices = self.crop_to_indices[normalized_crop]
            masked_logits = torch.full_like(logits, float("-inf"))
            masked_logits[valid_indices] = logits[valid_indices]
            active_probs = torch.softmax(masked_logits, dim=0)

            if global_top_crop != normalized_crop and global_top_conf >= 0.70:
                crop_mismatch_warning = (
                    f"The leaf visually resembles {global_top_crop} ({global_top_conf * 100:.1f}% "
                    f"unconditioned score), which differs from your selected crop '{normalized_crop}'. "
                    f"Please verify the selected crop."
                )
        else:
            active_probs = global_probs
            normalized_crop = "Auto"

        # Sort candidates (only non-zero if crop-conditioned)
        candidate_indices = (
            self.crop_to_indices[normalized_crop]
            if crop_conditioned
            else list(range(len(self.class_names)))
        )
        sorted_indices = sorted(
            candidate_indices,
            key=lambda i: float(active_probs[i].item()),
            reverse=True,
        )

        top_candidates: list[CandidatePrediction] = []
        for idx in sorted_indices[:3]:
            cls_id = self.class_names[idx]
            info = self.advisory_db[cls_id]
            top_candidates.append(
                CandidatePrediction(
                    class_id=cls_id,
                    crop=info["crop"],
                    disease=info["disease"],
                    confidence=round(float(active_probs[idx].item()), 4),
                    is_healthy=info["is_healthy"],
                )
            )

        best_idx = sorted_indices[0]
        best_class = self.class_names[best_idx]
        best_info = self.advisory_db[best_class]
        best_conf = float(active_probs[best_idx].item())
        second_conf = float(active_probs[sorted_indices[1]].item()) if len(sorted_indices) > 1 else 0.0
        margin = best_conf - second_conf

        # Normalized entropy over active candidate set
        active_vals = [float(active_probs[i].item()) for i in candidate_indices]
        num_active = len(active_vals)
        entropy = -sum(p * math.log(max(p, 1e-12)) for p in active_vals)
        norm_entropy = entropy / math.log(num_active) if num_active > 1 else 0.0

        # Uncertainty calibration
        is_uncertain = False
        uncertainty_reasons: list[str] = []

        if best_conf < 0.58:
            is_uncertain = True
            uncertainty_reasons.append(
                f"Low prediction confidence ({best_conf * 100:.1f}%)."
            )
        if margin < 0.15 and best_conf < 0.78:
            is_uncertain = True
            uncertainty_reasons.append(
                "Close similarity between top candidate diseases."
            )
        if norm_entropy > 0.75:
            is_uncertain = True
            uncertainty_reasons.append("High classification uncertainty across classes.")
        if not quality.passed:
            uncertainty_reasons.append("Image quality warnings detected.")
            if best_conf < 0.75:
                is_uncertain = True

        if best_conf >= 0.75 and margin >= 0.20 and not is_uncertain:
            confidence_level = "high"
        elif best_conf >= 0.55 and not is_uncertain:
            confidence_level = "moderate"
        else:
            confidence_level = "low"
            is_uncertain = True

        return PredictionResponse(
            selected_crop=normalized_crop,
            crop_conditioned=crop_conditioned,
            predicted_class=best_class,
            predicted_crop=best_info["crop"],
            predicted_disease=best_info["disease"],
            is_healthy=best_info["is_healthy"],
            confidence=round(best_conf, 4),
            confidence_level=confidence_level,
            is_uncertain=is_uncertain,
            uncertainty_reason=" ".join(uncertainty_reasons) if uncertainty_reasons else None,
            crop_mismatch_warning=crop_mismatch_warning,
            top_predictions=top_candidates,
            image_quality=quality,
            advisory=self._format_advisory(best_class),
            disclaimer=(
                "Preliminary AI screening only. Confirm with a local agricultural extension "
                "officer before applying chemical treatments."
            ),
        )
