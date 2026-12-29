"""Progressão sintética para o modo demonstração (sem câmera)."""

from __future__ import annotations

from typing import Any

from .music.library import get_shape
from .music.namer import DEFAULT_TUNING_ID, full_name_pt, get_tuning, transpose_name

DEMO_PROGRESSION: tuple[str, ...] = (
    "C_open",
    "G_open",
    "Am_open",
    "E1_maj",
    "Dm_open",
    "G_open",
    "C_open",
)
DEMO_HOLD_MS = 2500


def build_demo(tuning_id: str = DEFAULT_TUNING_ID) -> dict[str, Any]:
    tuning = get_tuning(tuning_id)
    progression: list[dict[str, Any]] = []
    for shape_id in DEMO_PROGRESSION:
        shape = get_shape(shape_id)
        name = transpose_name(shape.name, tuning.semitone_offset)
        progression.append(
            {
                "id": shape.id,
                "standard_name": shape.name,
                "name": name,
                "full_name": full_name_pt(name),
                "frets": list(shape.frets),
                "barre": shape.barre_dict(),
                "groups": [
                    {"first": g.first, "last": g.last, "fret": g.fret, "finger": g.finger}
                    for g in shape.groups
                ],
            }
        )
    return {
        "label": "Demonstração sintética",
        "note": "Progressão gerada pelo app para explorar a interface sem câmera.",
        "hold_ms": DEMO_HOLD_MS,
        "progression": progression,
    }


__all__ = ["DEMO_HOLD_MS", "DEMO_PROGRESSION", "build_demo"]
