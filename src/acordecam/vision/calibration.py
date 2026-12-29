"""Geometria do braço: calibração por homografia e posição dos trastes."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Iterable, Sequence

import numpy as np

MAX_FRET = 12
MIN_QUAD_AREA = 0.02

Point = tuple[float, float]


class CalibrationError(ValueError):
    """Levantada quando os quatro pontos de calibração não formam um braço válido."""


def _as_point(value: Any, name: str) -> Point:
    if isinstance(value, dict):
        value = (value.get("x"), value.get("y"))
    if not isinstance(value, (list, tuple)) or len(value) < 2:
        raise CalibrationError(f"Ponto '{name}' inválido.")
    try:
        x, y = float(value[0]), float(value[1])
    except (TypeError, ValueError) as exc:
        raise CalibrationError(f"Ponto '{name}' inválido.") from exc
    if not (math.isfinite(x) and math.isfinite(y)):
        raise CalibrationError(f"Ponto '{name}' inválido.")
    return x, y


@dataclass(frozen=True)
class Calibration:
    """Quatro cantos do braço em coordenadas normalizadas da imagem.

    Os pontos são as interseções das cordas extremas (6ª corda / Mi grave e
    1ª corda / Mi agudo) com a pestana e com o traste da 12ª casa.
    """

    nut_low: Point
    nut_high: Point
    twelfth_low: Point
    twelfth_high: Point

    @classmethod
    def from_mapping(cls, data: Any) -> "Calibration":
        if isinstance(data, Calibration):
            return data
        if not isinstance(data, dict):
            raise CalibrationError("Calibração precisa ser um objeto com os quatro pontos.")
        return cls(
            nut_low=_as_point(data.get("nut_low"), "nut_low"),
            nut_high=_as_point(data.get("nut_high"), "nut_high"),
            twelfth_low=_as_point(data.get("twelfth_low"), "twelfth_low"),
            twelfth_high=_as_point(data.get("twelfth_high"), "twelfth_high"),
        )

    def to_dict(self) -> dict[str, list[float]]:
        return {
            "nut_low": [self.nut_low[0], self.nut_low[1]],
            "nut_high": [self.nut_high[0], self.nut_high[1]],
            "twelfth_low": [self.twelfth_low[0], self.twelfth_low[1]],
            "twelfth_high": [self.twelfth_high[0], self.twelfth_high[1]],
        }

    def validate(self) -> "Calibration":
        points = [self.nut_low, self.nut_high, self.twelfth_low, self.twelfth_high]
        for name, (x, y) in zip(("nut_low", "nut_high", "twelfth_low", "twelfth_high"), points):
            if not (-0.25 <= x <= 1.25 and -0.25 <= y <= 1.25):
                raise CalibrationError(f"O ponto '{name}' está fora da área da câmera.")

        # Ordem perimetral: pestana (grave -> agudo) e 12ª casa (grave -> agudo).
        quad = [self.nut_low, self.twelfth_low, self.twelfth_high, self.nut_high]

        # Um quadrilátero convexo tem todas as viradas (cross products) com o mesmo sinal.
        # Verificamos convexidade antes da área para diagnosticar quadriláteros cruzados
        # (que podem ter área algébrica nula).
        signs: list[float] = []
        for i in range(4):
            ax, ay = quad[i]
            bx, by = quad[(i + 1) % 4]
            cx, cy = quad[(i + 2) % 4]
            cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx)
            if abs(cross) < 1e-6:
                raise CalibrationError("Os pontos estão alinhados. Ajuste os quatro cantos do braço.")
            signs.append(cross)
        if not (all(s > 0 for s in signs) or all(s < 0 for s in signs)):
            raise CalibrationError("Os pontos estão cruzados. A ordem deve ser pestana e 12ª casa, em cada corda.")

        area = 0.0
        for i in range(4):
            x1, y1 = quad[i]
            x2, y2 = quad[(i + 1) % 4]
            area += x1 * y2 - x2 * y1
        area = abs(area) / 2.0
        if area < MIN_QUAD_AREA:
            raise CalibrationError("Os pontos estão muito próximos. Enquadre melhor o braço do instrumento.")

        # O comprimento da pestana e da 12ª casa não podem ser desprezíveis.
        nut_width = math.dist(self.nut_low, self.nut_high)
        twelfth_width = math.dist(self.twelfth_low, self.twelfth_high)
        if nut_width < 0.04 or twelfth_width < 0.03:
            raise CalibrationError("As cordas extremas estão muito juntas. Aproxime a câmera do braço.")
        return self


def compute_homography(src: Sequence[Point], dst: Sequence[Point]) -> np.ndarray:
    """Homografia 3x3 que leva quatro pontos de ``src`` para ``dst``."""

    if len(src) != 4 or len(dst) != 4:
        raise ValueError("São necessários exatamente quatro pares de pontos.")
    matrix: list[list[float]] = []
    rhs: list[float] = []
    for (x, y), (u, v) in zip(src, dst):
        matrix.append([x, y, 1.0, 0.0, 0.0, 0.0, -u * x, -u * y])
        rhs.append(u)
        matrix.append([0.0, 0.0, 0.0, x, y, 1.0, -v * x, -v * y])
        rhs.append(v)
    try:
        h = np.linalg.solve(np.asarray(matrix, dtype=float), np.asarray(rhs, dtype=float))
    except np.linalg.LinAlgError as exc:
        raise CalibrationError("Não foi possível calcular a perspectiva com esses pontos.") from exc
    return np.asarray(
        [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1.0]],
        dtype=float,
    )


def apply_homography(matrix: np.ndarray, point: Point | Sequence[float]) -> Point:
    x, y = float(point[0]), float(point[1])
    vec = matrix @ np.asarray([x, y, 1.0], dtype=float)
    w = float(vec[2])
    if abs(w) < 1e-12:
        raise ValueError("Ponto no infinito da homografia.")
    return float(vec[0] / w), float(vec[1] / w)


def fret_to_t(fret: float) -> float:
    """Coordenada longitudinal canônica (0 = pestana, 1 = 12ª casa)."""

    return 2.0 * (1.0 - 2.0 ** (-float(fret) / 12.0))


def t_to_fret(t: float) -> float:
    """Casa contínua (0 = pestana, 12 = 12ª casa); cresce além da 12ª casa."""

    t = float(t)
    if t <= 0.0:
        return 0.0
    if t >= 1.999:
        return 60.0
    return -12.0 * math.log2(1.0 - t / 2.0)


# Ordem perimetral canônica: (u, t) com u = corda (0 = 6ª, 5 = 1ª) e t = longitudinal.
_CANONICAL_QUAD: tuple[Point, Point, Point, Point] = ((0.0, 0.0), (0.0, 1.0), (5.0, 1.0), (5.0, 0.0))


class FretboardMapper:
    """Converte entre pixels normalizados da câmera e coordenadas do braço."""

    def __init__(self, calibration: Calibration):
        self.calibration = calibration.validate()
        image_quad = [
            calibration.nut_low,
            calibration.twelfth_low,
            calibration.twelfth_high,
            calibration.nut_high,
        ]
        self._canonical_to_image = compute_homography(_CANONICAL_QUAD, image_quad)
        self._image_to_canonical = np.linalg.inv(self._canonical_to_image)

    @property
    def canonical_to_image_matrix(self) -> np.ndarray:
        return self._canonical_to_image

    def image_to_canonical(self, point: Point | Sequence[float]) -> tuple[float, float]:
        return apply_homography(self._image_to_canonical, point)

    def canonical_to_image(self, u: float, t: float) -> Point:
        return apply_homography(self._canonical_to_image, (u, t))

    def overlay(self, max_fret: int = MAX_FRET) -> dict[str, Any]:
        """Grade do braço em coordenadas normalizadas, pronta para o canvas."""

        def poly(points: Iterable[Point]) -> list[list[float]]:
            out = []
            for u, t in points:
                x, y = self.canonical_to_image(u, t)
                out.append([round(x, 5), round(y, 5)])
            return out

        strings = [
            {
                "string": 6 - index,
                "name": label,
                "points": poly([(float(index), 0.0), (float(index), fret_to_t(max_fret))]),
            }
            for index, label in enumerate(("E", "A", "D", "G", "B", "e"))
        ]
        frets = []
        for fret in range(1, max_fret + 1):
            t = fret_to_t(fret)
            label_x, label_y = self.canonical_to_image(5.45, t)
            frets.append(
                {
                    "fret": fret,
                    "points": poly([(-0.18, t), (5.18, t)]),
                    "label": [round(label_x, 5), round(label_y, 5)],
                }
            )
        dots = []
        for fret in (3, 5, 7, 9):
            dots.append({"fret": fret, "xy": list(self.canonical_to_image(2.5, fret_to_t(fret) - 0.035)), "double": False})
        # A 12ª casa tem dois marcadores.
        t12 = fret_to_t(12) - 0.035
        for u in (1.8, 3.2):
            dots.append({"fret": 12, "xy": list(self.canonical_to_image(u, t12)), "double": True})
        for dot in dots:
            dot["xy"] = [round(dot["xy"][0], 5), round(dot["xy"][1], 5)]

        bounds = poly([(-0.3, -0.04), (5.3, -0.04), (5.3, fret_to_t(max_fret) + 0.03), (-0.3, fret_to_t(max_fret) + 0.03)])
        matrix = [[float(v) for v in row] for row in self._canonical_to_image]
        return {
            "unit": "normalized",
            "max_fret": max_fret,
            "matrix": matrix,
            "bounds": bounds,
            "strings": strings,
            "frets": frets,
            "dots": dots,
        }
