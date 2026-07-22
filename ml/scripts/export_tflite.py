from __future__ import annotations

import argparse
import sys
from pathlib import Path

import tensorflow as tf

SCRIPT_DIR = Path(__file__).resolve().parent
SRC_DIR = SCRIPT_DIR.parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from fitbuddy_ml.config import MODEL_PATH, TFLITE_MODEL_PATH  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export the trained Keras model to TensorFlow Lite.")
    parser.add_argument("--model", type=Path, default=MODEL_PATH, help="Path to the trained .keras model.")
    parser.add_argument("--output", type=Path, default=TFLITE_MODEL_PATH, help="Path to save the .tflite file.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    if not args.model.exists():
        raise FileNotFoundError(f"Trained model not found: {args.model}")

    model = tf.keras.models.load_model(args.model)
    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.target_spec.supported_ops = [
        tf.lite.OpsSet.TFLITE_BUILTINS,
        tf.lite.OpsSet.SELECT_TF_OPS,
    ]
    converter._experimental_lower_tensor_list_ops = False
    tflite_model = converter.convert()

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(tflite_model)

    print(f"TFLite model saved to: {args.output}")


if __name__ == "__main__":
    main()
