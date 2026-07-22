from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import tensorflow as tf
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix

SCRIPT_DIR = Path(__file__).resolve().parent
SRC_DIR = SCRIPT_DIR.parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from fitbuddy_ml.config import (  # noqa: E402
    FINAL_LABEL_MAP_PATH,
    FINAL_MODEL_PATH,
    FINAL_TRAINING_SUMMARY_PATH,
    LABEL_MAP_PATH,
    MODEL_PATH,
    PROCESSED_DATASET_PATH,
    TRAINING_SUMMARY_PATH,
)
from fitbuddy_ml.dataset_io import load_npz_dataset  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train the FitBuddy exercise recognition model.")
    parser.add_argument("--dataset", type=Path, default=PROCESSED_DATASET_PATH, help="Path to the landmark dataset .npz.")
    parser.add_argument("--model-output", type=Path, default=MODEL_PATH, help="Path to save the trained model.")
    parser.add_argument("--label-map-output", type=Path, default=LABEL_MAP_PATH, help="Path to save label map json.")
    parser.add_argument(
        "--summary-output",
        type=Path,
        default=TRAINING_SUMMARY_PATH,
        help="Path to save training summary json.",
    )
    parser.add_argument(
        "--final-train",
        action="store_true",
        help="After evaluation training, train one final deployment model on the full cleaned dataset.",
    )
    parser.add_argument(
        "--final-model-output",
        type=Path,
        default=FINAL_MODEL_PATH,
        help="Path to save the final full-dataset model when --final-train is used.",
    )
    parser.add_argument(
        "--final-label-map-output",
        type=Path,
        default=FINAL_LABEL_MAP_PATH,
        help="Path to save the final full-dataset label map when --final-train is used.",
    )
    parser.add_argument(
        "--final-summary-output",
        type=Path,
        default=FINAL_TRAINING_SUMMARY_PATH,
        help="Path to save the final full-dataset training summary when --final-train is used.",
    )
    parser.add_argument("--epochs", type=int, default=35, help="Training epochs.")
    parser.add_argument("--batch-size", type=int, default=16, help="Training batch size.")
    return parser.parse_args()


def build_model(sequence_length: int, feature_count: int, class_count: int) -> tf.keras.Model:
    inputs = tf.keras.Input(shape=(sequence_length, feature_count), name="pose_sequence")
    x = tf.keras.layers.Masking(mask_value=0.0)(inputs)
    x = tf.keras.layers.Bidirectional(tf.keras.layers.LSTM(64, return_sequences=True))(x)
    x = tf.keras.layers.Dropout(0.25)(x)
    x = tf.keras.layers.LSTM(32)(x)
    x = tf.keras.layers.Dense(64, activation="relu")(x)
    x = tf.keras.layers.Dropout(0.2)(x)
    outputs = tf.keras.layers.Dense(class_count, activation="softmax", name="exercise_class")(x)

    model = tf.keras.Model(inputs=inputs, outputs=outputs, name="fitbuddy_exercise_classifier")
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def build_video_level_split(
    labels: np.ndarray,
    video_paths: list[str],
    label_names: list[str],
    validation_ratio: float = 0.2,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray, list[str], list[str]]:
    rng = np.random.default_rng(seed)
    video_paths_array = np.asarray(video_paths)
    validation_mask = np.zeros(len(labels), dtype=bool)
    train_videos: list[str] = []
    validation_videos: list[str] = []

    videos_by_label: dict[int, list[str]] = defaultdict(list)
    for label_index in range(len(label_names)):
        label_video_paths = np.unique(video_paths_array[labels == label_index]).tolist()
        if len(label_video_paths) < 2:
            raise RuntimeError(
                f"Video-level validation needs at least 2 distinct videos for '{label_names[label_index]}'."
            )
        videos_by_label[label_index] = label_video_paths

    for label_index, label_video_paths in videos_by_label.items():
        shuffled = label_video_paths[:]
        rng.shuffle(shuffled)
        validation_count = max(1, int(round(len(shuffled) * validation_ratio)))
        validation_selection = shuffled[:validation_count]
        train_selection = shuffled[validation_count:]

        if not train_selection:
            raise RuntimeError(
                f"Video-level validation left no training videos for '{label_names[label_index]}'."
            )

        validation_videos.extend(validation_selection)
        train_videos.extend(train_selection)

        label_mask = labels == label_index
        validation_mask |= label_mask & np.isin(video_paths_array, validation_selection)

    train_indices = np.flatnonzero(~validation_mask)
    validation_indices = np.flatnonzero(validation_mask)
    return train_indices, validation_indices, sorted(train_videos), sorted(validation_videos)


def build_class_weight(labels: np.ndarray, class_count: int) -> dict[int, float]:
    class_counts = np.bincount(labels, minlength=class_count)
    return {
        class_index: float(len(labels) / (class_count * count))
        for class_index, count in enumerate(class_counts)
        if count > 0
    }


def build_callbacks() -> list[tf.keras.callbacks.Callback]:
    return [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss",
            patience=6,
            restore_best_weights=True,
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss",
            factor=0.5,
            patience=3,
            min_lr=1e-5,
        ),
    ]


def main() -> None:
    args = parse_args()
    tf.random.set_seed(42)
    np.random.seed(42)

    samples, labels, label_names, video_paths, metadata = load_npz_dataset(args.dataset)

    if len(np.unique(labels)) < 2:
        raise RuntimeError("Training needs at least 2 exercise classes with samples.")

    sequence_length = samples.shape[1]
    feature_count = samples.shape[2]
    class_count = len(label_names)

    train_indices, validation_indices, train_videos, validation_videos = build_video_level_split(
        labels=labels,
        video_paths=video_paths,
        label_names=label_names,
    )
    X_train = samples[train_indices]
    X_val = samples[validation_indices]
    y_train = labels[train_indices]
    y_val = labels[validation_indices]

    model = build_model(sequence_length, feature_count, class_count)
    class_weight = build_class_weight(y_train, class_count)
    callbacks = build_callbacks()

    print("Training started...")
    print(f"Train samples: {len(X_train)}")
    print(f"Validation samples: {len(X_val)}")
    print(f"Train videos: {len(train_videos)}")
    print(f"Validation videos: {len(validation_videos)}")
    print(f"Class weights: {class_weight}")

    history = model.fit(
        X_train,
        y_train,
        validation_data=(X_val, y_val),
        epochs=args.epochs,
        batch_size=args.batch_size,
        callbacks=callbacks,
        class_weight=class_weight,
        verbose=1,
    )

    predictions = model.predict(X_val, verbose=0)
    y_pred = predictions.argmax(axis=1)

    accuracy = float(accuracy_score(y_val, y_pred))
    report = classification_report(y_val, y_pred, target_names=label_names, output_dict=True, zero_division=0)
    matrix = confusion_matrix(y_val, y_pred).tolist()
    val_accuracy_history = history.history.get("val_accuracy", [0.0])
    val_loss_history = history.history.get("val_loss", [0.0])
    best_epoch = int(np.argmin(val_loss_history) + 1)

    args.model_output.parent.mkdir(parents=True, exist_ok=True)
    model.save(args.model_output)

    label_map = {str(index): label for index, label in enumerate(label_names)}
    args.label_map_output.write_text(json.dumps(label_map, indent=2))

    summary = {
        "dataset_path": str(args.dataset),
        "model_path": str(args.model_output),
        "label_map_path": str(args.label_map_output),
        "sequence_length": int(sequence_length),
        "feature_count": int(feature_count),
        "class_count": int(class_count),
        "train_samples": int(len(X_train)),
        "validation_samples": int(len(X_val)),
        "split_mode": "video_level",
        "train_video_count": int(len(train_videos)),
        "validation_video_count": int(len(validation_videos)),
        "train_videos": train_videos,
        "validation_videos": validation_videos,
        "class_weight": class_weight,
        "trained_epochs": int(len(history.history.get("loss", []))),
        "best_epoch": best_epoch,
        "validation_accuracy": accuracy,
        "best_val_accuracy": float(max(val_accuracy_history)),
        "best_val_loss": float(min(val_loss_history)),
        "confusion_matrix": matrix,
        "classification_report": report,
        "dataset_metadata": metadata,
    }
    args.summary_output.write_text(json.dumps(summary, indent=2))

    if args.final_train:
        print("\nStarting final full-dataset training...")
        print(f"Using best epoch count from evaluation: {best_epoch}")

        final_model = build_model(sequence_length, feature_count, class_count)
        full_dataset_class_weight = build_class_weight(labels, class_count)
        final_history = final_model.fit(
            samples,
            labels,
            epochs=best_epoch,
            batch_size=args.batch_size,
            class_weight=full_dataset_class_weight,
            verbose=1,
        )

        args.final_model_output.parent.mkdir(parents=True, exist_ok=True)
        final_model.save(args.final_model_output)

        final_label_map = {str(index): label for index, label in enumerate(label_names)}
        args.final_label_map_output.write_text(json.dumps(final_label_map, indent=2))

        final_summary = {
            "dataset_path": str(args.dataset),
            "model_path": str(args.final_model_output),
            "label_map_path": str(args.final_label_map_output),
            "sequence_length": int(sequence_length),
            "feature_count": int(feature_count),
            "class_count": int(class_count),
            "training_mode": "full_dataset_final",
            "training_samples": int(len(samples)),
            "video_count": int(len(set(video_paths))),
            "selected_epoch_count": best_epoch,
            "class_weight": full_dataset_class_weight,
            "source_evaluation_model_path": str(args.model_output),
            "source_evaluation_summary_path": str(args.summary_output),
            "evaluation_validation_accuracy": accuracy,
            "evaluation_best_epoch": best_epoch,
            "trained_epochs": int(len(final_history.history.get("loss", []))),
            "dataset_metadata": metadata,
        }
        args.final_summary_output.write_text(json.dumps(final_summary, indent=2))
        print(f"Final model saved to: {args.final_model_output}")
        print(f"Final label map saved to: {args.final_label_map_output}")
        print(f"Final training summary saved to: {args.final_summary_output}")

    print("\nTraining finished.")
    print(f"Validation accuracy: {accuracy:.4f}")
    print(f"Model saved to: {args.model_output}")
    print(f"Label map saved to: {args.label_map_output}")
    print(f"Summary saved to: {args.summary_output}")


if __name__ == "__main__":
    main()
