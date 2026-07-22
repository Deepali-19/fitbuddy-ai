#!/bin/zsh

set -euo pipefail

ROOT="/Users/deepalisingh/Ai  project"
ENV_PATH="$ROOT/.venv-fitbuddy"

export MPLCONFIGDIR="$ROOT/.cache/matplotlib"
export XDG_CACHE_HOME="$ROOT/.cache"
mkdir -p "$MPLCONFIGDIR" "$XDG_CACHE_HOME/fontconfig" "$ROOT/notebooks"

exec conda run -p "$ENV_PATH" python -m jupyter lab --notebook-dir "$ROOT/notebooks"
