"""
Download a 15-class real leaf image subset from the public PlantVillage-Dataset
repository on GitHub (spMohanty/PlantVillage-Dataset, raw/color) for training
and validating LeafMedic's MobileNetV2 disease classifier.

Usage:
    python ml/download_plantvillage_subset.py --per-class 40
"""

import argparse
import concurrent.futures
import json
from pathlib import Path
import urllib.parse
import requests

GITHUB_API_CONTENTS = (
    "https://api.github.com/repos/spMohanty/PlantVillage-Dataset/contents/raw/color/{folder}"
)

# 15 PlantVillage classes spanning 5 crops (Apple, Corn, Grape, Potato, Tomato)
PLANTVILLAGE_FOLDERS = [
    "Apple___Apple_scab",
    "Apple___Black_rot",
    "Apple___healthy",
    "Corn_(maize)___Common_rust_",
    "Corn_(maize)___Northern_Leaf_Blight",
    "Corn_(maize)___healthy",
    "Grape___Black_rot",
    "Grape___Esca_(Black_Measles)",
    "Grape___healthy",
    "Potato___Early_blight",
    "Potato___Late_blight",
    "Potato___healthy",
    "Tomato___Early_blight",
    "Tomato___Late_blight",
    "Tomato___healthy",
]


def download_file(item: dict, dest_dir: Path, timeout: int = 20) -> bool:
    url = item.get("download_url")
    name = item.get("name")
    if not url or not name:
        return False
    dest_path = dest_dir / name
    if dest_path.exists() and dest_path.stat().st_size > 1024:
        return True
    try:
        resp = requests.get(url, timeout=timeout)
        if resp.status_code == 200 and len(resp.content) > 1024:
            dest_path.write_bytes(resp.content)
            return True
    except Exception:
        return False
    return False


def fetch_class_images(folder: str, raw_root: Path, per_class: int, workers: int) -> dict:
    encoded = urllib.parse.quote(folder, safe="")
    api_url = GITHUB_API_CONTENTS.format(folder=encoded)
    dest_dir = raw_root / folder
    dest_dir.mkdir(parents=True, exist_ok=True)

    existing = [p for p in dest_dir.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"}]
    if len(existing) >= per_class:
        return {"folder": folder, "downloaded": 0, "total": len(existing), "status": "cached"}

    resp = requests.get(
        api_url,
        headers={"Accept": "application/vnd.github.v3+json", "User-Agent": "LeafMedic-Downloader"},
        timeout=30,
    )
    if resp.status_code != 200:
        return {
            "folder": folder,
            "downloaded": 0,
            "total": len(existing),
            "status": f"http_{resp.status_code}",
        }

    items = [
        it
        for it in resp.json()
        if isinstance(it, dict)
        and it.get("type") == "file"
        and str(it.get("name", "")).lower().endswith((".jpg", ".jpeg", ".png"))
    ][:per_class]

    downloaded = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(download_file, it, dest_dir) for it in items]
        for fut in concurrent.futures.as_completed(futures):
            if fut.result():
                downloaded += 1

    total = len([p for p in dest_dir.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"}])
    return {"folder": folder, "downloaded": downloaded, "total": total, "status": "ok"}


def main():
    parser = argparse.ArgumentParser(description="Download 15-class PlantVillage subset")
    parser.add_argument("--raw-dir", type=Path, default=Path("dataset/raw"))
    parser.add_argument("--per-class", type=int, default=40)
    parser.add_argument("--workers", type=int, default=8)
    args = parser.parse_args()

    args.raw_dir.mkdir(parents=True, exist_ok=True)
    results = []
    for idx, folder in enumerate(PLANTVILLAGE_FOLDERS, start=1):
        print(f"[{idx}/{len(PLANTVILLAGE_FOLDERS)}] Fetching {folder}...")
        res = fetch_class_images(folder, args.raw_dir, args.per_class, args.workers)
        print(f"   -> {res['status']} (total={res['total']})")
        results.append(res)

    summary_path = args.raw_dir / "download_summary.json"
    summary_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"\nSaved download summary to {summary_path}")


if __name__ == "__main__":
    main()
