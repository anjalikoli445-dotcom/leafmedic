"""
Start FastAPI with uvicorn, probe all endpoints end-to-end, and shut down cleanly.
"""

import glob
import subprocess
import sys
import time
from pathlib import Path

import requests

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
PYTHON = str(PROJECT_ROOT / "backend" / ".venv" / "Scripts" / "python.exe")
BASE_URL = "http://127.0.0.1:8000"


def main():
    proc = subprocess.Popen(
        [
            PYTHON,
            "-m",
            "uvicorn",
            "app.main:app",
            "--app-dir",
            str(PROJECT_ROOT / "backend"),
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    try:
        ready = False
        for _ in range(40):
            if proc.poll() is not None:
                out = proc.stdout.read() if proc.stdout else ""
                raise RuntimeError(f"uvicorn exited early ({proc.returncode}):\n{out}")
            try:
                r = requests.get(f"{BASE_URL}/api/health", timeout=1)
                if r.status_code == 200:
                    ready = True
                    break
            except Exception:
                time.sleep(0.5)

        if not ready:
            raise RuntimeError("Timed out waiting for FastAPI server to bind 127.0.0.1:8000")

        health = requests.get(f"{BASE_URL}/api/health", timeout=5).json()
        assert health["status"] == "ok" and health["model_loaded"] is True
        assert health["num_classes"] == 15

        crops = requests.get(f"{BASE_URL}/api/crops", timeout=5).json()
        assert crops["total_crops"] == 5 and crops["total_classes"] == 15

        diseases = requests.get(f"{BASE_URL}/api/diseases", timeout=5).json()
        assert diseases["count"] == 15

        metrics = requests.get(f"{BASE_URL}/api/model-metrics", timeout=5).json()
        assert metrics["model_loaded"] is True
        assert metrics["model_metadata"]["test_accuracy"] is not None

        test_img = glob.glob(str(PROJECT_ROOT / "dataset" / "prepared" / "test" / "Potato___Late_blight" / "*.jpg"))[0]
        with open(test_img, "rb") as f:
            pred = requests.post(
                f"{BASE_URL}/api/predict",
                files={"file": ("leaf.jpg", f, "image/jpeg")},
                data={"crop": "Potato"},
                timeout=15,
            )
        assert pred.status_code == 200, pred.text
        pred_json = pred.json()
        assert pred_json["crop_conditioned"] is True
        assert pred_json["predicted_crop"] == "Potato"
        assert len(pred_json["advisory"]["symptoms"]) >= 3

        rec = requests.post(
            f"{BASE_URL}/api/recommend-crop",
            json={
                "soil_type": "Loamy",
                "climate": "Warm",
                "season": "Summer",
                "water_availability": "Moderate",
            },
            timeout=5,
        )
        assert rec.status_code == 200
        assert len(rec.json()["recommended_crops"]) == 3

        print("All FastAPI endpoints verified successfully!")
        print(f"  /api/health -> model_loaded={health['model_loaded']}, test_accuracy={health['test_accuracy']}")
        print(f"  /api/crops -> {crops['total_crops']} crops, {crops['total_classes']} classes")
        print(f"  /api/predict -> {pred_json['predicted_class']} ({pred_json['confidence']:.3f}, {pred_json['confidence_level']})")
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    main()
