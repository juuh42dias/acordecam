"""Dos 21 landmarks da mão aos dedos que pressionam cordas e casas."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Sequence

from .calibration import MAX_FRET, FretboardMapper, fret_to_t, t_to_fret

FINGER_NAMES: dict[int, str] = {1: "Indicador", 2: "Médio", 3: "Anelar", 4: "Mínimo", 5: "Polegar"}
# Índices dos landmarks de ponta de dedo no MediaPipe Hand Landmarker.
FINGERTIP_LANDMARKS: dict[int, int] = {1: 8, 2: 12, 3: 16, 4: 20}

_FRET_MIN_CONT = 0.45
_FRET_MAX_CONT = MAX_FRET + 0.6


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


@dataclass(frozen=True)
class FingerObservation:
    """Um dedo visto dentro da região do braço."""

    finger: int
    u: float
    fret_cont: float
    string: int
    fret: int
    string_fit: float
    fret_fit: float
    image_xy: tuple[float, float]

    @property
    def confidence(self) -> float:
        return _clamp(0.5 * self.string_fit + 0.5 * self.fret_fit)

    def to_dict(self) -> dict[str, Any]:
        return {
            "finger": self.finger,
            "name": FINGER_NAMES[self.finger],
            "u": round(self.u, 3),
            "fret_cont": round(self.fret_cont, 3),
            "string": self.string,
            "string_number": 6 - self.string,
            "fret": self.fret,
            "confidence": round(self.confidence, 3),
            "x": round(self.image_xy[0], 5),
            "y": round(self.image_xy[1], 5),
        }


def extract_fingertips(
    landmarks: Sequence[Sequence[float]],
    mapper: FretboardMapper,
    *,
    max_fret: int = MAX_FRET,
) -> list[FingerObservation]:
    """Mapeia as pontas dos dedos (índice, médio, anelar, mínimo) para corda/casa.

    ``landmarks`` usa coordenadas normalizadas do MediaPipe: ``(x, y)`` ou
    ``(x, y, z)``. O polegar não é considerado para pestana.
    """

    if len(landmarks) < 21:
        return []
    observations: list[FingerObservation] = []
    for finger, landmark_index in FINGERTIP_LANDMARKS.items():
        landmark = landmarks[landmark_index]
        x, y = float(landmark[0]), float(landmark[1])
        u, t = mapper.image_to_canonical((x, y))
        if not (-0.7 <= u <= 5.7):
            continue
        fret_cont = t_to_fret(t)
        if not (_FRET_MIN_CONT <= fret_cont <= min(_FRET_MAX_CONT, max_fret + 0.6)):
            continue
        fret = int(round(fret_cont))
        if fret < 1 or fret > max_fret:
            continue
        # O indicador pode aparecer um pouco além das cordas extremas ao deitar
        # uma pestana; os demais dedos precisam estar claramente sobre uma corda.
        string_margin = 0.6 if (finger == 1 and (u <= 0.05 or u >= 4.95)) else 0.45
        nearest_string = int(math.floor(u + 0.5))
        nearest_string = max(0, min(5, nearest_string))
        du = abs(u - nearest_string)
        if du > string_margin:
            continue
        fret_fit = _clamp(1.0 - abs(fret_cont - fret) / 0.6)
        string_fit = _clamp(1.0 - du / 0.6)
        observations.append(
            FingerObservation(
                finger=finger,
                u=u,
                fret_cont=fret_cont,
                string=nearest_string,
                fret=fret,
                string_fit=string_fit,
                fret_fit=fret_fit,
                image_xy=(x, y),
            )
        )
    observations.sort(key=lambda item: item.finger)
    return observations


__all__ = [
    "FINGER_NAMES",
    "FINGERTIP_LANDMARKS",
    "FingerObservation",
    "extract_fingertips",
    "fret_to_t",
]
