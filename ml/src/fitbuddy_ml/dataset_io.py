from __future__ import annotations

import json
from pathlib import Path

import numpy as np


def save_npz_dataset(
    output_path: Path,
    samples: np.ndarray,
    labels: np.ndarray,
    label_names: list[str],
    video_paths: list[str],
    metadata: dict,
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        output_path,
        samples=samples,
        labels=labels,
        label_names=np.asarray(label_names),
        video_paths=np.asarray(video_paths),
        metadata=np.asarray(json.dumps(metadata)),
    )


def load_npz_dataset(dataset_path: Path) -> tuple[np.ndarray, np.ndarray, list[str], list[str], dict]:
    bundle = np.load(dataset_path, allow_pickle=True)
    metadata = json.loads(str(bundle["metadata"].item()))
    return (
        bundle["samples"].astype(np.float32),
        bundle["labels"].astype(np.int64),
        bundle["label_names"].tolist(),
        bundle["video_paths"].tolist(),
        metadata,
    )
