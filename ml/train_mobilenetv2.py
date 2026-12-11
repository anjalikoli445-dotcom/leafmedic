"""
Train and evaluate MobileNetV2 on the prepared 15-class LeafMedic dataset.

Usage:
    python ml/train_mobilenetv2.py --data-dir dataset/prepared --epochs 8
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torchvision import datasets, models, transforms
from torchvision.models import MobileNet_V2_Weights


IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


def build_model(num_classes: int, pretrained: bool = True) -> nn.Module:
    weights = MobileNet_V2_Weights.DEFAULT if pretrained else None
    model = models.mobilenet_v2(weights=weights)

    # Freeze early feature extractors and fine-tune the last 4 residual blocks + classifier
    for param in model.features[:-4].parameters():
        param.requires_grad = False

    in_features = model.classifier[1].in_features
    model.classifier = nn.Sequential(
        nn.Dropout(p=0.25),
        nn.Linear(in_features, num_classes),
    )
    return model


def get_dataloaders(data_dir: Path, batch_size: int = 16, image_size: int = 224):
    train_tf = transforms.Compose(
        [
            transforms.RandomResizedCrop(image_size, scale=(0.75, 1.0)),
            transforms.RandomHorizontalFlip(p=0.5),
            transforms.RandomVerticalFlip(p=0.25),
            transforms.RandomRotation(degrees=20),
            transforms.ColorJitter(brightness=0.15, contrast=0.15, saturation=0.15),
            transforms.ToTensor(),
            transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
        ]
    )
    eval_tf = transforms.Compose(
        [
            transforms.Resize((image_size, image_size)),
            transforms.ToTensor(),
            transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
        ]
    )

    train_ds = datasets.ImageFolder(data_dir / "train", transform=train_tf)
    val_ds = datasets.ImageFolder(data_dir / "val", transform=eval_tf)
    test_ds = datasets.ImageFolder(data_dir / "test", transform=eval_tf)

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, num_workers=0)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=0)
    test_loader = DataLoader(test_ds, batch_size=batch_size, shuffle=False, num_workers=0)

    return train_ds, val_ds, test_ds, train_loader, val_loader, test_loader


def compute_classification_metrics(
    y_true: list[int], y_pred: list[int], class_names: list[str]
) -> tuple[dict, list[list[int]]]:
    num_classes = len(class_names)
    cm = np.zeros((num_classes, num_classes), dtype=int)
    for t, p in zip(y_true, y_pred):
        cm[t, p] += 1

    report: dict = {}
    precisions, recalls, f1s, supports = [], [], [], []
    for idx, cls in enumerate(class_names):
        tp = int(cm[idx, idx])
        fp = int(cm[:, idx].sum() - tp)
        fn = int(cm[idx, :].sum() - tp)
        support = int(cm[idx, :].sum())
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        report[cls] = {
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1-score": round(f1, 4),
            "support": support,
        }
        precisions.append(prec)
        recalls.append(rec)
        f1s.append(f1)
        supports.append(support)

    total_support = sum(supports) or 1
    report["macro avg"] = {
        "precision": round(float(np.mean(precisions)), 4),
        "recall": round(float(np.mean(recalls)), 4),
        "f1-score": round(float(np.mean(f1s)), 4),
        "support": total_support,
    }
    report["weighted avg"] = {
        "precision": round(sum(p * s for p, s in zip(precisions, supports)) / total_support, 4),
        "recall": round(sum(r * s for r, s in zip(recalls, supports)) / total_support, 4),
        "f1-score": round(sum(f * s for f, s in zip(f1s, supports)) / total_support, 4),
        "support": total_support,
    }
    return report, cm.tolist()


@torch.no_grad()
def evaluate(model: nn.Module, loader: DataLoader, criterion: nn.Module, device: torch.device):
    model.eval()
    total_loss = 0.0
    all_preds = []
    all_labels = []

    for images, labels in loader:
        images = images.to(device)
        labels = labels.to(device)
        logits = model(images)
        loss = criterion(logits, labels)
        total_loss += loss.item() * images.size(0)
        preds = logits.argmax(dim=1)
        all_preds.extend(preds.cpu().tolist())
        all_labels.extend(labels.cpu().tolist())

    avg_loss = total_loss / max(len(all_labels), 1)
    acc = float(np.mean(np.array(all_preds) == np.array(all_labels))) if all_labels else 0.0
    return avg_loss, acc, all_labels, all_preds


def train(
    data_dir: Path,
    model_dir: Path,
    advisory_path: Path,
    epochs: int = 8,
    batch_size: int = 16,
    lr: float = 3e-4,
):
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Training MobileNetV2 on device: {device}")

    train_ds, val_ds, test_ds, train_loader, val_loader, test_loader = get_dataloaders(
        data_dir, batch_size=batch_size
    )
    class_names = train_ds.classes
    num_classes = len(class_names)
    print(
        f"Classes ({num_classes}): {class_names}\n"
        f"Samples -> train: {len(train_ds)}, val: {len(val_ds)}, test: {len(test_ds)}"
    )

    model = build_model(num_classes=num_classes, pretrained=True).to(device)
    criterion = nn.CrossEntropyLoss(label_smoothing=0.05)
    optimizer = torch.optim.AdamW(
        [p for p in model.parameters() if p.requires_grad],
        lr=lr,
        weight_decay=1e-4,
    )
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)

    model_dir.mkdir(parents=True, exist_ok=True)
    checkpoint_path = model_dir / "leafmedic_mobilenetv2.pt"

    best_val_acc = -1.0
    history = []
    start_time = time.time()

    for epoch in range(1, epochs + 1):
        model.train()
        running_loss = 0.0
        correct = 0
        total = 0

        for images, labels in train_loader:
            images = images.to(device)
            labels = labels.to(device)
            optimizer.zero_grad()
            logits = model(images)
            loss = criterion(logits, labels)
            loss.backward()
            optimizer.step()

            running_loss += loss.item() * images.size(0)
            correct += (logits.argmax(dim=1) == labels).sum().item()
            total += images.size(0)

        scheduler.step()
        train_loss = running_loss / max(total, 1)
        train_acc = correct / max(total, 1)
        val_loss, val_acc, _, _ = evaluate(model, val_loader, criterion, device)

        history.append(
            {
                "epoch": epoch,
                "train_loss": round(train_loss, 4),
                "train_acc": round(train_acc, 4),
                "val_loss": round(val_loss, 4),
                "val_acc": round(val_acc, 4),
            }
        )
        print(
            f"Epoch {epoch:02d}/{epochs:02d} | "
            f"train_loss={train_loss:.4f} train_acc={train_acc:.4f} | "
            f"val_loss={val_loss:.4f} val_acc={val_acc:.4f}"
        )

        if val_acc >= best_val_acc:
            best_val_acc = val_acc
            torch.save(
                {
                    "architecture": "mobilenet_v2",
                    "class_names": class_names,
                    "image_size": 224,
                    "mean": IMAGENET_MEAN,
                    "std": IMAGENET_STD,
                    "state_dict": model.state_dict(),
                },
                checkpoint_path,
            )

    elapsed = round(time.time() - start_time, 2)
    best_ckpt = torch.load(checkpoint_path, map_location=device, weights_only=False)
    model.load_state_dict(best_ckpt["state_dict"])

    test_loss, test_acc, y_true, y_pred = evaluate(model, test_loader, criterion, device)
    report_dict, cm = compute_classification_metrics(y_true, y_pred, class_names)

    advisory = json.loads(advisory_path.read_text(encoding="utf-8"))
    crop_to_classes = {}
    for cls in class_names:
        crop = advisory.get(cls, {}).get("crop", cls.split("___")[0])
        crop_to_classes.setdefault(crop, []).append(cls)

    metadata = {
        "architecture": "MobileNetV2 (ImageNet pretrained + fine-tuned)",
        "num_classes": num_classes,
        "class_names": class_names,
        "crop_to_classes": crop_to_classes,
        "image_size": 224,
        "normalization": {"mean": IMAGENET_MEAN, "std": IMAGENET_STD},
        "dataset_splits": {
            "train": len(train_ds),
            "val": len(val_ds),
            "test": len(test_ds),
        },
        "training_epochs": epochs,
        "training_seconds": elapsed,
        "best_val_accuracy": round(best_val_acc, 4),
        "test_loss": round(test_loss, 4),
        "test_accuracy": round(test_acc, 4),
        "macro_f1": round(report_dict["macro avg"]["f1-score"], 4),
        "weighted_f1": round(report_dict["weighted avg"]["f1-score"], 4),
        "classification_report": report_dict,
        "confusion_matrix": cm,
        "history": history,
    }

    metadata_path = model_dir / "model_metadata.json"
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"\nTraining complete in {elapsed}s!")
    print(f"Best Val Acc: {best_val_acc:.4f} | Test Acc: {test_acc:.4f} | Macro F1: {metadata['macro_f1']:.4f}")
    print(f"Saved model -> {checkpoint_path}")
    print(f"Saved metadata -> {metadata_path}")


def main():
    parser = argparse.ArgumentParser(description="Train LeafMedic MobileNetV2 classifier")
    parser.add_argument("--data-dir", type=Path, default=Path("dataset/prepared"))
    parser.add_argument("--model-dir", type=Path, default=Path("backend/model"))
    parser.add_argument("--advisory", type=Path, default=Path("backend/data/disease_advisory.json"))
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=3e-4)
    args = parser.parse_args()

    train(
        data_dir=args.data_dir,
        model_dir=args.model_dir,
        advisory_path=args.advisory,
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
    )


if __name__ == "__main__":
    main()
