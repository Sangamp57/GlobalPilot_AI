"""CLI wrapper: train forecasting models on the processed trade panel and write artifacts.

Usage:
    python backend/scripts/train_forecast.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ml.train import train_and_evaluate  # noqa: E402


def main() -> int:
    report = train_and_evaluate()
    print(json.dumps({"selected_model": report["selected_model"], "models": report["models"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
