"""Teoria e lógica musical do AcordeCam."""

from .library import ChordShape, DEFAULT_LIBRARY, FingerGroup, get_shape
from .matcher import ChordMatch, match_chords
from .namer import TUNINGS, Tuning, full_name_pt, get_tuning, transpose_name
from .tabs import TabEvent, render_ascii

__all__ = [
    "ChordMatch",
    "ChordShape",
    "DEFAULT_LIBRARY",
    "FingerGroup",
    "TUNINGS",
    "TabEvent",
    "Tuning",
    "full_name_pt",
    "get_shape",
    "get_tuning",
    "match_chords",
    "render_ascii",
    "transpose_name",
]
