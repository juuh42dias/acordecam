"""Afinações, transposição de nomes de acordes e nomes por extenso em português."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

ROOT_PC: dict[str, int] = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
    "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}
SHARP_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
FLAT_NAMES = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")

_ROOT_PT: dict[str, str] = {
    "C": "Dó", "C#": "Dó♯", "Db": "Ré♭", "D": "Ré", "D#": "Mi♭", "Eb": "Mi♭",
    "E": "Mi", "F": "Fá", "F#": "Fá♯", "Gb": "Sol♭", "G": "Sol", "G#": "Sol♯",
    "Ab": "Lá♭", "A": "Lá", "A#": "Lá♯", "Bb": "Si♭", "B": "Si",
}
_QUALITY_PT: dict[str, str] = {
    "": "maior",
    "m": "menor",
    "7": "com sétima",
    "m7": "menor com sétima",
    "maj7": "maior com sétima maior",
    "6": "maior com sexta",
    "m6": "menor com sexta",
    "sus2": "suspenso (2ª)",
    "sus4": "suspenso (4ª)",
    "add9": "maior com nona adicionada",
    "5": "power chord (quinta)",
    "dim": "diminuto",
    "aug": "aumentado",
}


@dataclass(frozen=True)
class Tuning:
    id: str
    label: str
    strings: tuple[str, ...]  # da 6ª para a 1ª corda, como exibido
    semitone_offset: int  # deslocamento uniforme em relação à afinação padrão
    ascii_labels_high_to_low: tuple[str, ...]  # rótulos das linhas da tablatura (1ª → 6ª)

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["strings"] = list(self.strings)
        data["ascii_labels_high_to_low"] = list(self.ascii_labels_high_to_low)
        return data


TUNINGS: dict[str, Tuning] = {
    "standard": Tuning(
        id="standard",
        label="Padrão (E A D G B E)",
        strings=("E", "A", "D", "G", "B", "E"),
        semitone_offset=0,
        ascii_labels_high_to_low=("e", "B", "G", "D", "A", "E"),
    ),
    "half_down": Tuning(
        id="half_down",
        label="Meio tom abaixo (E♭ A♭ D♭ G♭ B♭ E♭)",
        strings=("E♭", "A♭", "D♭", "G♭", "B♭", "E♭"),
        semitone_offset=-1,
        ascii_labels_high_to_low=("Eb", "Bb", "Gb", "Db", "Ab", "Eb"),
    ),
    "whole_down": Tuning(
        id="whole_down",
        label="Um tom abaixo (D G C F A D)",
        strings=("D", "G", "C", "F", "A", "D"),
        semitone_offset=-2,
        ascii_labels_high_to_low=("D", "A", "F", "C", "G", "D"),
    ),
}
DEFAULT_TUNING_ID = "standard"


def get_tuning(tuning_id: str) -> Tuning:
    try:
        return TUNINGS[tuning_id]
    except KeyError as exc:
        raise ValueError(f"Afinação desconhecida: {tuning_id}") from exc


def parse_chord_name(name: str) -> tuple[str, str]:
    """Separa fundamental e qualidade: ``"F#m7"`` → ``("F#", "m7")``."""

    if not name or name[0] not in "ABCDEFG":
        raise ValueError(f"Nome de acorde inválido: {name!r}")
    root = name[0]
    rest = name[1:]
    if rest[:1] in ("#", "b"):
        root += rest[0]
        rest = rest[1:]
    if root not in ROOT_PC:
        raise ValueError(f"Fundamental inválida em {name!r}")
    if rest not in _QUALITY_PT:
        raise ValueError(f"Qualidade de acorde desconhecida em {name!r}")
    return root, rest


def transpose_name(name: str, semitones: int) -> str:
    """Transpõe o símbolo do acorde mantendo a qualidade."""

    if semitones == 0:
        return name
    root, quality = parse_chord_name(name)
    pc = (ROOT_PC[root] + semitones) % 12
    table = FLAT_NAMES if semitones < 0 else SHARP_NAMES
    return f"{table[pc]}{quality}"


def full_name_pt(name: str) -> str:
    """Nome por extenso em português: ``"Am7"`` → ``"Lá menor com sétima"``."""

    root, quality = parse_chord_name(name)
    root_pt = _ROOT_PT.get(root)
    if root_pt is None:
        raise ValueError(f"Fundamental inválida em {name!r}")
    quality_pt = _QUALITY_PT.get(quality)
    if quality_pt is None:
        return root_pt
    return f"{root_pt} {quality_pt}"


__all__ = [
    "DEFAULT_TUNING_ID",
    "FLAT_NAMES",
    "ROOT_PC",
    "SHARP_NAMES",
    "TUNINGS",
    "Tuning",
    "full_name_pt",
    "get_tuning",
    "parse_chord_name",
    "transpose_name",
]
