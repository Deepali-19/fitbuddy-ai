from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
SRC_DIR = SCRIPT_DIR.parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from fitbuddy_ml.config import (  # noqa: E402
    EXERCISE_LABELS,
    POSE_LANDMARKER_TASK_PATH,
    PROCESSED_DATASET_PATH,
    RAW_DATA_ROOT,
    SEQUENCE_LENGTH,
    SEQUENCE_STRIDE,
    VIDEO_EXTENSIONS,
)
from fitbuddy_ml.dataset_io import save_npz_dataset  # noqa: E402
from fitbuddy_ml.pose_utils import build_sliding_windows, extract_landmarks_from_video  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Extract MediaPipe pose landmarks from exercise videos.")
    parser.add_argument("--raw-root", type=Path, default=RAW_DATA_ROOT, help="Folder containing exercise video folders.")
    parser.add_argument(
        "--output",
        type=Path,
        default=PROCESSED_DATASET_PATH,
        help="Output .npz dataset path.",
    )
    parser.add_argument("--sequence-length", type=int, default=SEQUENCE_LENGTH, help="Frames per training sample.")
    parser.add_argument("--stride", type=int, default=SEQUENCE_STRIDE, help="Sliding window step size.")
    parser.add_argument(
        "--pose-model",
        type=Path,
        default=POSE_LANDMARKER_TASK_PATH,
        help="Local path for the MediaPipe pose landmarker task file.",
    )
    return parser.parse_args()


def find_videos(folder: Path) -> list[Path]:
    return sorted(path for path in folder.iterdir() if path.is_file() and path.suffix.lower() in VIDEO_EXTENSIONS)


def main() -> None:
    args = parse_args()
    samples = []
    labels = []
    video_paths: list[str] = []
    label_names = list(EXERCISE_LABELS.keys())
    video_count_by_label: Counter[str] = Counter()
    window_count_by_label: Counter[str] = Counter()

    if not args.raw_root.exists():
        raise FileNotFoundError(f"Raw data folder not found: {args.raw_root}")

    print("Starting landmark extraction...")
    print(f"Raw root: {args.raw_root}")

    for label_index, label_key in enumerate(label_names):
        exercise_folder = args.raw_root / label_key
        if not exercise_folder.exists():
            print(f"Skipping missing folder: {exercise_folder}")
            continue

        videos = find_videos(exercise_folder)
        video_count_by_label[label_key] = len(videos)
        print(f"\n{label_key}: found {len(videos)} video(s)")

        for video_path in videos:
            frames = extract_landmarks_from_video(video_path, task_path=args.pose_model)
            windows = build_sliding_windows(
                frames,
                sequence_length=args.sequence_length,
                stride=args.stride,
            )

            if len(windows) == 0:
                print(f"  - no usable frames: {video_path.name}")
                continue

            samples.extend(windows)
            labels.extend([label_index] * len(windows))
            video_paths.extend([str(video_path)] * len(windows))
            window_count_by_label[label_key] += len(windows)
            print(f"  - {video_path.name}: {len(frames)} frames -> {len(windows)} sample window(s)")

    if not samples:
        raise RuntimeError(
            "No training samples were created. Add videos to ml/data/raw/<exercise_name>/ and run again."
        )

    sample_array = np.asarray(samples, dtype=np.float32)
    label_array = np.asarray(labels, dtype=np.int64)

    metadata = {
        "exercise_display_names": EXERCISE_LABELS,
        "sequence_length": args.sequence_length,
        "stride": args.stride,
        "feature_representation": "pose_centered_xyz_plus_visibility",
        "videos_per_label": dict(video_count_by_label),
        "windows_per_label": dict(window_count_by_label),
        "sample_count": int(len(sample_array)),
        "feature_count": int(sample_array.shape[-1]),
    }

    save_npz_dataset(
        output_path=args.output,
        samples=sample_array,
        labels=label_array,
        label_names=label_names,
        video_paths=video_paths,
        metadata=metadata,
    )

    metadata_path = args.output.with_suffix(".metadata.json")
    metadata_path.write_text(json.dumps(metadata, indent=2))

    print("\nDataset saved successfully.")
    print(f"Samples shape: {sample_array.shape}")
    print(f"Labels shape: {label_array.shape}")
    print(f"Output file: {args.output}")
    print(f"Metadata file: {metadata_path}")


if __name__ == "__main__":
    main()
