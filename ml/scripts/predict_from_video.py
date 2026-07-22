from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import tensorflow as tf

SCRIPT_DIR = Path(__file__).resolve().parent
SRC_DIR = SCRIPT_DIR.parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from fitbuddy_ml.config import LABEL_MAP_PATH, MODEL_PATH, SEQUENCE_LENGTH, SEQUENCE_STRIDE  # noqa: E402
from fitbuddy_ml.pose_utils import build_sliding_windows, extract_landmarks_from_video  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Predict exercise class from one video.")
    parser.add_argument("--video", type=Path, required=True, help="Path to the video file.")
    parser.add_argument("--model", type=Path, default=MODEL_PATH, help="Path to the trained .keras model.")
    parser.add_argument("--label-map", type=Path, default=LABEL_MAP_PATH, help="Path to label map json.")
    parser.add_argument("--pose-model", type=Path, default=None, help="Optional local MediaPipe pose task file path.")
    parser.add_argument("--sequence-length", type=int, default=SEQUENCE_LENGTH, help="Frames per prediction window.")
    parser.add_argument("--stride", type=int, default=SEQUENCE_STRIDE, help="Sliding window step size.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    if not args.video.exists():
        raise FileNotFoundError(f"Video not found: {args.video}")
    if not args.model.exists():
        raise FileNotFoundError(f"Model not found: {args.model}")
    if not args.label_map.exists():
        raise FileNotFoundError(f"Label map not found: {args.label_map}")

    label_map = json.loads(args.label_map.read_text())
    model = tf.keras.models.load_model(args.model)

    frames = extract_landmarks_from_video(args.video, task_path=args.pose_model)
    windows = build_sliding_windows(frames, sequence_length=args.sequence_length, stride=args.stride)

    if len(windows) == 0:
        raise RuntimeError("No prediction windows could be built from this video.")

    probabilities = model.predict(windows, verbose=0)
    average_probabilities = probabilities.mean(axis=0)
    best_index = int(np.argmax(average_probabilities))
    best_label = label_map[str(best_index)]
    best_confidence = float(average_probabilities[best_index])

    print(f"Video: {args.video}")
    print(f"Predicted exercise: {best_label}")
    print(f"Confidence: {best_confidence:.4f}")
    print("\nAll class probabilities:")

    for index, probability in enumerate(average_probabilities):
        label = label_map[str(index)]
        print(f"  {label:15s} {float(probability):.4f}")


if __name__ == "__main__":
    main()
