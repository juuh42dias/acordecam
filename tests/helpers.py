"""Fixtures e dados sintéticos compartilhados pelos testes."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence

from acordecam.music.library import ChordShape
from acordecam.vision.calibration import Calibration, FretboardMapper, fret_to_t
from acordecam.vision.hand_tracker import HandDetection

RECT_CALIBRATION: dict[str, list[float]] = {
    "nut_low": [0.08, 0.82],
    "nut_high": [0.08, 0.18],
    "twelfth_low": [0.92, 0.82],
    "twelfth_high": [0.92, 0.18],
}

# Braço em perspectiva (semelhante a uma câmera um pouco à direita e acima).
PERSPECTIVE_CALIBRATION: dict[str, list[float]] = {
    "nut_low": [0.14, 0.78],
    "nut_high": [0.17, 0.32],
    "twelfth_low": [0.86, 0.71],
    "twelfth_high": [0.82, 0.38],
}


def rect_mapper() -> FretboardMapper:
    return FretboardMapper(Calibration.from_mapping(RECT_CALIBRATION))


@dataclass(frozen=True)
class Obs:
    finger: int
    u: float
    fret_cont: float


def synth_observations(shape: ChordShape, jitter: float = 0.07) -> list[Obs]:
    """Gera pontas de dedo plausíveis para uma forma, respeitando até 4 dedos.

    Pestanas principais usam o indicador espiando além da 1ª corda. Mini-pestanas
    usam um dedo com a ponta na última corda do grupo; grupos sem dedo preferido
    são tocados com um dedo por corda quando há dedos livres.
    """

    free = [1, 2, 3, 4]
    tasks: list[tuple[int, list[tuple[float, int]]]] = []

    def take(preferred: int | None = None) -> int:
        if preferred in free:
            free.remove(preferred)  # type: ignore[arg-type]
            return preferred  # type: ignore[return-value]
        return free.pop(0)

    for gi, group in enumerate(shape.groups):
        width = group.width
        if width == 1:
            tasks.append((gi, [(float(group.first), take(group.finger))]))
        elif group.finger is not None and width >= 5:
            tasks.append((gi, [(group.last + 0.18, take(group.finger))]))
        elif group.finger is not None:
            if group.finger in free:
                tasks.append((gi, [(group.last + 0.12, take(group.finger))]))
            elif len(free) >= width:
                tasks.append((gi, [(float(s), take()) for s in range(group.first, group.last + 1)]))
            else:
                tasks.append((gi, [(group.last + 0.12, take())]))
        else:
            if len(free) >= width:
                tasks.append((gi, [(float(s), take()) for s in range(group.first, group.last + 1)]))
            else:
                tasks.append((gi, [(group.last + 0.12, take())]))

    observations: list[Obs] = []
    for gi, items in tasks:
        group = shape.groups[gi]
        for k, (position, finger) in enumerate(items):
            if group.width == 1:
                u = position + (jitter if (gi + k) % 2 else -jitter)
                u = max(0.0, min(5.0, u))
            else:
                u = position + (jitter * 0.5 if (gi + k) % 2 else -jitter * 0.3)
                u = min(5.35, u)
            f = group.fret - 0.2 + (0.04 if gi % 2 else -0.04)
            observations.append(Obs(finger=finger, u=u, fret_cont=f))
    return observations


def landmarks_for_obs(mapper: FretboardMapper, observations: Iterable[Obs]) -> list[tuple[float, float, float]]:
    """Cria 21 landmarks com as pontas dos dedos nas posições canônicas pedidas."""

    points: list[list[float]] = [[0.0, 0.0, 0.0] for _ in range(21)]
    tip_map = {1: 8, 2: 12, 3: 16, 4: 20}
    for obs in observations:
        t = fret_to_t(obs.fret_cont)
        x, y = mapper.canonical_to_image(obs.u, t)
        points[tip_map[obs.finger]] = [x, y, 0.0]
    return [(p[0], p[1], p[2]) for p in points]


class FakeTracker:
    """Rastreador determinístico para testes; devolve as detecções configuradas."""

    def __init__(self, detections: Sequence[HandDetection] | None = None):
        self.detections = list(detections or [])
        self.calls = 0

    def detect(self, rgb_image) -> list[HandDetection]:
        self.calls += 1
        return list(self.detections)

    def close(self) -> None:
        pass
