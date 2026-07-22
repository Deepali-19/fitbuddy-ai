from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[3]
ML_ROOT = PROJECT_ROOT / "ml"
DATA_ROOT = ML_ROOT / "data"
RAW_DATA_ROOT = DATA_ROOT / "raw"
PROCESSED_DATA_ROOT = DATA_ROOT / "processed"
MODEL_ROOT = ML_ROOT / "models"
ASSET_ROOT = ML_ROOT / "assets"

EXERCISE_LABELS = {
    "squat": "Squats",
    "pushup": "Push-ups",
    "situp": "Sit-ups",
    "lunge": "Lunges",
    "jumping_jack": "Jumping Jacks",
    "plank": "Plank",
}

VIDEO_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}

SEQUENCE_LENGTH = 30
SEQUENCE_STRIDE = 15
POSE_LANDMARK_COUNT = 33
LANDMARK_FEATURE_SIZE = 4
FRAME_FEATURE_COUNT = POSE_LANDMARK_COUNT * LANDMARK_FEATURE_SIZE

PROCESSED_DATASET_PATH = PROCESSED_DATA_ROOT / "exercise_landmarks.npz"
MODEL_PATH = MODEL_ROOT / "exercise_classifier.keras"
LABEL_MAP_PATH = MODEL_ROOT / "label_map.json"
TRAINING_SUMMARY_PATH = MODEL_ROOT / "training_summary.json"
TFLITE_MODEL_PATH = MODEL_ROOT / "exercise_classifier.tflite"
FINAL_MODEL_PATH = MODEL_ROOT / "exercise_classifier_final.keras"
FINAL_LABEL_MAP_PATH = MODEL_ROOT / "label_map_final.json"
FINAL_TRAINING_SUMMARY_PATH = MODEL_ROOT / "final_training_summary.json"
FINAL_TFLITE_MODEL_PATH = MODEL_ROOT / "exercise_classifier_final.tflite"
POSE_LANDMARKER_TASK_PATH = ASSET_ROOT / "pose_landmarker_lite.task"
POSE_LANDMARKER_TASK_URL = (
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
    "pose_landmarker_lite/float16/latest/pose_landmarker_lite.task"
)
