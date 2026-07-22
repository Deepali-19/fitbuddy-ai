FitBuddy AI

FitBuddy AI is a smart fitness training project that combines a live workout web app with a custom machine learning pipeline for exercise recognition.

## Live Web App

- Live site: https://fitbuddy-ai-35982.web.app
- GitHub repo: https://github.com/Deepali-19/fitbuddy-ai

## What This Project Does

FitBuddy AI helps users train with better structure and feedback through:

- live camera-based workout guidance,
- rep and hold tracking,
- posture and movement feedback,
- voice coaching during workouts,
- meal logging and calorie estimation,
- dashboard, calendar, and profile tracking,
- a custom ML pipeline for multi-exercise recognition.

## Supported Exercises

- Squats
- Push-ups
- Sit-ups
- Lunges
- Jumping Jacks
- Plank

## Project Structure

```text
fitbuddy-ai/
  ml/         # ML pipeline, scripts, raw exercise data, review assets
  notebooks/  # notebook experiments and sandbox work
  scripts/    # helper scripts
  web/        # React + Vite web application
```

## Tech Stack

### Web

- React
- Vite
- Firebase Auth
- Firestore
- MediaPipe Tasks Vision
- Recharts

### ML

- Python
- Landmark extraction pipeline
- Custom training scripts for exercise classification

## Main Features

### 1. Smart workout mode

The web app uses the camera to track body movement and guide the user through supported exercises.

### 2. Rep and posture feedback

FitBuddy AI tracks exercise progress and gives feedback such as depth, body positioning, and pacing.

### 3. Voice coaching

Workout guidance includes spoken cues during live sessions.

### 4. Meal and progress tracking

Users can log meals, view dashboard summaries, and review training history in the calendar.

### 5. Custom ML pipeline

The `ml/` folder contains the exercise-classification workflow, including raw video data, landmark extraction, model training, and export utilities.

## Run The Web App Locally

```bash
cd web
npm install
npm run dev
```

## Build The Web App

```bash
cd web
npm run build
```

## Run The ML Workflow

From the project root:

```bash
python ml/scripts/extract_landmarks.py
python ml/scripts/train_exercise_model.py --final-train
```

## Submission Scope

This repository focuses on the completed web platform and the ML training pipeline. The mobile/app expansion was intentionally skipped for the current submission so the web experience could be completed properly.
