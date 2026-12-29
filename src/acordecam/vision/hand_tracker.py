"""Wrapper do MediaPipe Hand Landmarker (duas mãos, modo imagem)."""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

MODEL_FILENAME = "hand_landmarker.task"
DEFAULT_MODEL_PATH = Path(__file__).resolve().parent.parent / "assets" / "models" / MODEL_FILENAME


class ModelNotFoundError(FileNotFoundError):
    """O arquivo .task do MediaPipe não foi encontrado."""


@dataclass(frozen=True)
class HandDetection:
    landmarks: tuple[tuple[float, float, float], ...]  # 21 pontos normalizados (x, y, z)
    label: str
    score: float


class HandTracker:
    """Detecta até duas mãos por quadro e devolve 21 landmarks normalizados."""

    def __init__(
        self,
        model_path: str | Path | None = None,
        *,
        max_hands: int = 2,
        min_detection_confidence: float = 0.45,
        min_presence_confidence: float = 0.45,
    ) -> None:
        path = Path(model_path) if model_path is not None else DEFAULT_MODEL_PATH
        if not path.is_file():
            raise ModelNotFoundError(f"Modelo do MediaPipe não encontrado em {path}")
        self.model_path = path
        self._lock = threading.Lock()
        # Import tardio: mantém testes unitários e o modo demo leves.
        import mediapipe as mp
        from mediapipe.tasks import python as mp_tasks
        from mediapipe.tasks.python import vision

        self._mp = mp
        options = vision.HandLandmarkerOptions(
            base_options=mp_tasks.BaseOptions(model_asset_path=str(path)),
            running_mode=vision.RunningMode.IMAGE,
            num_hands=max_hands,
            min_hand_detection_confidence=min_detection_confidence,
            min_hand_presence_confidence=min_presence_confidence,
            min_tracking_confidence=min_presence_confidence,
        )
        self._landmarker = vision.HandLandmarker.create_from_options(options)

    def detect(self, rgb_image: "Any") -> list[HandDetection]:
        import numpy as np

        if rgb_image is None or getattr(rgb_image, "size", 0) == 0:
            return []
        contiguous = np.ascontiguousarray(rgb_image)
        mp_image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=contiguous)
        with self._lock:
            result = self._landmarker.detect(mp_image)
        detections: list[HandDetection] = []
        for index, hand in enumerate(result.hand_landmarks):
            handedness = result.handedness[index][0] if index < len(result.handedness) else None
            points = tuple((float(p.x), float(p.y), float(getattr(p, "z", 0.0))) for p in hand)
            detections.append(
                HandDetection(
                    landmarks=points,
                    label=str(handedness.category_name) if handedness is not None else "Unknown",
                    score=float(handedness.score) if handedness is not None else 1.0,
                )
            )
        return detections

    def close(self) -> None:
        close = getattr(self._landmarker, "close", None)
        if callable(close):
            close()

    @staticmethod
    def landmarks_as_lists(landmarks: Sequence[Sequence[float]]) -> list[list[float]]:
        return [[float(p[0]), float(p[1]), float(p[2]) if len(p) > 2 else 0.0] for p in landmarks]


__all__ = ["DEFAULT_MODEL_PATH", "HandDetection", "HandTracker", "ModelNotFoundError"]
