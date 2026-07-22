from __future__ import annotations

from pathlib import Path
from urllib.request import urlretrieve

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision

from fitbuddy_ml.config import (
    FRAME_FEATURE_COUNT,
    POSE_LANDMARK_COUNT,
    POSE_LANDMARKER_TASK_PATH,
    POSE_LANDMARKER_TASK_URL,
    SEQUENCE_LENGTH,
)

LEFT_SHOULDER_INDEX = 11
RIGHT_SHOULDER_INDEX = 12
LEFT_HIP_INDEX = 23
RIGHT_HIP_INDEX = 24


def empty_frame_features() -> np.ndarray:
    return np.zeros(FRAME_FEATURE_COUNT, dtype=np.float32)


def normalize_pose_landmarks(landmark_array: np.ndarray) -> np.ndarray:
    coordinates = landmark_array[:, :3]
    visibility = landmark_array[:, 3:4]

    hip_center = (
        coordinates[LEFT_HIP_INDEX] + coordinates[RIGHT_HIP_INDEX]
    ) / 2.0
    shoulder_center = (
        coordinates[LEFT_SHOULDER_INDEX] + coordinates[RIGHT_SHOULDER_INDEX]
    ) / 2.0

    torso_size = np.linalg.norm(shoulder_center[:2] - hip_center[:2])
    offsets_xy = coordinates[:, :2] - hip_center[:2]
    max_distance = np.linalg.norm(offsets_xy, axis=1).max(initial=0.0)
    pose_size = max(torso_size * 2.5, max_distance, 1e-6)

    normalized_coordinates = (coordinates - hip_center) / pose_size
    normalized_landmarks = np.concatenate(
        [normalized_coordinates, visibility],
        axis=1,
    )
    return normalized_landmarks.astype(np.float32)


def landmarks_to_array(landmarks) -> np.ndarray:
    if not landmarks:
        return empty_frame_features()

    landmark_array = np.zeros((POSE_LANDMARK_COUNT, 4), dtype=np.float32)
    for index, landmark in enumerate(landmarks[:POSE_LANDMARK_COUNT]):
        landmark_array[index] = (
            landmark.x,
            landmark.y,
            landmark.z,
            landmark.visibility,
        )

    normalized_landmarks = normalize_pose_landmarks(landmark_array)
    return normalized_landmarks.reshape(FRAME_FEATURE_COUNT)


def ensure_pose_task_file(task_path: Path = POSE_LANDMARKER_TASK_PATH) -> Path:
    task_path.parent.mkdir(parents=True, exist_ok=True)
    if task_path.exists():
        return task_path

    print(f"Downloading pose model to {task_path} ...")
    urlretrieve(POSE_LANDMARKER_TASK_URL, task_path)
    return task_path


def create_pose_landmarker(task_path: Path | None = None) -> vision.PoseLandmarker:
    resolved_task_path = ensure_pose_task_file(task_path or POSE_LANDMARKER_TASK_PATH)
    options = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(
            model_asset_path=str(resolved_task_path),
            delegate=BaseOptions.Delegate.CPU,
        ),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
        min_pose_detection_confidence=0.5,
        min_pose_presence_confidence=0.5,
        min_tracking_confidence=0.5,
    )
    return vision.PoseLandmarker.create_from_options(options)


def extract_landmarks_from_video(video_path: Path, task_path: Path | None = None) -> list[np.ndarray]:
    capture = cv2.VideoCapture(str(video_path))
    frames: list[np.ndarray] = []
    fps = capture.get(cv2.CAP_PROP_FPS) or 30.0

    with create_pose_landmarker(task_path) as pose_landmarker:
        frame_index = 0
        while True:
            ok, frame = capture.read()
            if not ok:
                break

            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
            timestamp_ms = int((frame_index / fps) * 1000)
            result = pose_landmarker.detect_for_video(mp_image, timestamp_ms)
            landmarks = result.pose_landmarks[0] if result.pose_landmarks else None
            frames.append(landmarks_to_array(landmarks))
            frame_index += 1

    capture.release()
    return frames


def build_sliding_windows(
    frames: list[np.ndarray],
    sequence_length: int = SEQUENCE_LENGTH,
    stride: int = 15,
) -> np.ndarray:
    if not frames:
        return np.empty((0, sequence_length, FRAME_FEATURE_COUNT), dtype=np.float32)

    frame_array = np.asarray(frames, dtype=np.float32)

    if len(frame_array) < sequence_length:
        padded = np.zeros((sequence_length, FRAME_FEATURE_COUNT), dtype=np.float32)
        padded[: len(frame_array)] = frame_array
        return padded[np.newaxis, ...]

    windows = []
    for start in range(0, len(frame_array) - sequence_length + 1, stride):
        windows.append(frame_array[start : start + sequence_length])

    if not windows:
        return np.empty((0, sequence_length, FRAME_FEATURE_COUNT), dtype=np.float32)

    return np.asarray(windows, dtype=np.float32)
