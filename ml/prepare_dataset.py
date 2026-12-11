"""
Dataset consolidation, label standardization, quality inspection, duplicate
removal, and stratified train/val/test splitting for LeafMedic.

Usage:
    python ml/prepare_dataset.py --raw-dir dataset/raw --out-dir dataset/prepared
"""

import argparse
import hashlib
import json
import random
import shutil
from collections import defaultdict
from pathlib import Path

import imagehash
import numpy as np
from PIL import Image, ImageOps


SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def load_alias_map(advisory_path: Path) -> tuple[dict[str, str], list[str]]:
    data = json.loads(advisory_path.read_text(encoding="utf-8"))
    alias_to_class = {}
    canonical_classes = sorted(data.keys())
    for class_id, info in data.items():
        alias_to_class[class_id.lower()] = class_id
        for alias in info.get("aliases", []):
            alias_to_class[alias.lower()] = class_id
    return alias_to_class, canonical_classes


def compute_sharpness_score(gray_arr: np.ndarray) -> float:
    """Compute Laplacian-equivalent gradient energy without needing OpenCV."""
    arr = gray_arr.astype(np.float32)
    lap = (
        arr[:-2, 1:-1]
        + arr[2:, 1:-1]
        + arr[1:-1, :-2]
        + arr[1:-1, 2:]
        - 4.0 * arr[1:-1, 1:-1]
    )
    return float(np.var(lap))


def inspect_image(
    path: Path,
    min_size: int = 128,
    min_sharpness: float = 12.0,
    min_brightness: float = 12.0,
    max_brightness: float = 245.0,
) -> tuple[bool, str, dict]:
    try:
        with Image.open(path) as img:
            img.verify()
        with Image.open(path) as img:
            img = ImageOps.exif_transpose(img).convert("RGB")
            w, h = img.size
            if w < min_size or h < min_size:
                return False, "low_resolution", {"width": w, "height": h}

            gray = np.asarray(img.convert("L"), dtype=np.float32)
            mean_brightness = float(np.mean(gray))
            if mean_brightness < min_brightness or mean_brightness > max_brightness:
                return False, "bad_exposure", {"mean_brightness": round(mean_brightness, 2)}

            sharpness = compute_sharpness_score(gray)
            if sharpness < min_sharpness:
                return False, "too_blurry", {"sharpness": round(sharpness, 2)}

            phash = imagehash.dhash(img, hash_size=8)
            return True, "ok", {
                "width": w,
                "height": h,
                "mean_brightness": round(mean_brightness, 2),
                "sharpness": round(sharpness, 2),
                "dhash": str(phash),
            }
    except Exception as exc:
        return False, "corrupt_file", {"error": str(exc)}


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def is_near_duplicate(dhash_str: str, seen_hashes: list[imagehash.ImageHash], max_dist: int = 2) -> bool:
    current = imagehash.hex_to_hash(dhash_str)
    for prev in seen_hashes:
        if (current - prev) <= max_dist:
            return True
    seen_hashes.append(current)
    return False


def prepare_dataset(
    raw_dir: Path,
    out_dir: Path,
    advisory_path: Path,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = 42,
) -> dict:
    alias_to_class, canonical_classes = load_alias_map(advisory_path)

    if out_dir.exists():
        shutil.rmtree(out_dir)
    for split in ("train", "val", "test"):
        (out_dir / split).mkdir(parents=True, exist_ok=True)

    seen_sha256 = set()
    seen_dhashes: list[imagehash.ImageHash] = []

    rejection_counts = defaultdict(int)
    unmapped_folders = []
    valid_records = []

    for folder in sorted(raw_dir.iterdir()):
        if not folder.is_dir():
            continue
        canonical = alias_to_class.get(folder.name.lower())
        if not canonical:
            unmapped_folders.append(folder.name)
            continue

        for img_path in sorted(folder.rglob("*")):
            if not img_path.is_file() or img_path.suffix.lower() not in SUPPORTED_EXTENSIONS:
                continue

            digest = file_sha256(img_path)
            if digest in seen_sha256:
                rejection_counts["exact_duplicate"] += 1
                continue
            seen_sha256.add(digest)

            ok, reason, metrics = inspect_image(img_path)
            if not ok:
                rejection_counts[reason] += 1
                continue

            if is_near_duplicate(metrics["dhash"], seen_dhashes, max_dist=2):
                rejection_counts["perceptual_duplicate"] += 1
                continue

            valid_records.append(
                {
                    "path": img_path,
                    "class_id": canonical,
                    "metrics": metrics,
                }
            )

    if not valid_records:
        raise RuntimeError(f"No valid images found in {raw_dir}")

    rng = random.Random(seed)
    by_class: dict[str, list[int]] = defaultdict(list)
    for idx, rec in enumerate(valid_records):
        by_class[rec["class_id"]].append(idx)

    train_idx, val_idx, test_idx = [], [], []
    for cls_id in sorted(by_class):
        cls_indices = by_class[cls_id][:]
        rng.shuffle(cls_indices)
        n = len(cls_indices)
        n_test = max(1, round(n * test_ratio)) if n >= 3 else 0
        n_val = max(1, round(n * val_ratio)) if n - n_test >= 2 else 0
        test_idx.extend(cls_indices[:n_test])
        val_idx.extend(cls_indices[n_test : n_test + n_val])
        train_idx.extend(cls_indices[n_test + n_val :])

    split_map = {"train": train_idx, "val": val_idx, "test": test_idx}
    per_class_counts = {c: {"train": 0, "val": 0, "test": 0, "total": 0} for c in canonical_classes}

    for split_name, idxs in split_map.items():
        for i in idxs:
            rec = valid_records[i]
            cls = rec["class_id"]
            dest_cls_dir = out_dir / split_name / cls
            dest_cls_dir.mkdir(parents=True, exist_ok=True)
            dest_file = dest_cls_dir / f"{cls}_{per_class_counts[cls][split_name]:04d}.jpg"

            with Image.open(rec["path"]) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.save(dest_file, format="JPEG", quality=95)

            per_class_counts[cls][split_name] += 1
            per_class_counts[cls]["total"] += 1

    report = {
        "total_valid_images": len(valid_records),
        "splits": {k: len(v) for k, v in split_map.items()},
        "num_classes_with_data": sum(1 for v in per_class_counts.values() if v["total"] > 0),
        "rejections": dict(rejection_counts),
        "unmapped_folders": unmapped_folders,
        "per_class_counts": per_class_counts,
    }

    report_path = out_dir / "dataset_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Dataset prepared in {out_dir}")
    print(f"Valid images: {report['total_valid_images']} | Splits: {report['splits']}")
    print(f"Rejections: {report['rejections']}")
    return report


def main():
    parser = argparse.ArgumentParser(description="Prepare and validate LeafMedic 15-class dataset")
    parser.add_argument("--raw-dir", type=Path, default=Path("dataset/raw"))
    parser.add_argument("--out-dir", type=Path, default=Path("dataset/prepared"))
    parser.add_argument("--advisory", type=Path, default=Path("backend/data/disease_advisory.json"))
    args = parser.parse_args()

    prepare_dataset(args.raw_dir, args.out_dir, args.advisory)


if __name__ == "__main__":
    main()
