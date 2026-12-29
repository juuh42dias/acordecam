"""Biblioteca de acordes: formas abertas e pestanas móveis (E e A)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

MAX_SHAPE_FRET = 12

# Nomes das fundamentais nas pestanas. A grafia privilegia tonalidades usuais de violão.
_E_ROOTS = {1: "F", 2: "F#", 3: "G", 4: "G#", 5: "A", 6: "Bb", 7: "B", 8: "C", 9: "C#", 10: "D"}
_A_ROOTS = {1: "Bb", 2: "B", 3: "C", 4: "C#", 5: "D", 6: "Eb", 7: "E", 8: "F", 9: "F#"}


@dataclass(frozen=True)
class FingerGroup:
    """Conjunto de cordas consecutivas que um ou mais dedos pressionam na mesma casa.

    ``first`` e ``last`` são índices de corda (0 = 6ª corda / Mi grave, 5 = 1ª corda / Mi agudo).
    Um grupo de largura 1 é um dedo em uma corda; um grupo mais largo aceita desde
    uma ponta de dedo (mini-pestana) até um dedo por corda.
    """

    first: int
    last: int
    fret: int
    finger: int | None = None

    @property
    def width(self) -> int:
        return self.last - self.first + 1


@dataclass(frozen=True)
class Barre:
    first: int
    last: int
    fret: int
    finger: int = 1


@dataclass(frozen=True)
class ChordShape:
    id: str
    root: str
    quality: str
    frets: tuple[int | None, ...]  # 6 posições, da 6ª para a 1ª corda; None = abafada
    groups: tuple[FingerGroup, ...]
    barre: Barre | None = None
    position: str = "open"  # "open" ou "barre"

    @property
    def name(self) -> str:
        return f"{self.root}{self.quality}"

    @property
    def tag(self) -> str:
        return f"{self.name} · {self.position}"

    def barre_dict(self) -> dict[str, int] | None:
        if self.barre is None:
            return None
        return {
            "first": self.barre.first,
            "last": self.barre.last,
            "fret": self.barre.fret,
            "finger": self.barre.finger,
        }

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "root": self.root,
            "quality": self.quality,
            "frets": list(self.frets),
            "groups": [
                {"first": g.first, "last": g.last, "fret": g.fret, "finger": g.finger}
                for g in self.groups
            ],
            "barre": self.barre_dict(),
            "position": self.position,
        }


def _groups(*items: Iterable[int | None]) -> tuple[FingerGroup, ...]:
    return tuple(FingerGroup(*item) for item in items)  # type: ignore[arg-type]


def _open(
    shape_id: str,
    root: str,
    quality: str,
    frets: tuple[int | None, ...],
    groups: Iterable[tuple[int, int, int] | tuple[int, int, int, int]],
    barre: Barre | None = None,
) -> ChordShape:
    return ChordShape(
        id=shape_id,
        root=root,
        quality=quality,
        frets=frets,
        groups=_groups(*groups),
        barre=barre,
        position="open",
    )


def _open_shapes() -> list[ChordShape]:
    return [
        # --- Dó ---
        _open("C_open", "C", "", (None, 3, 2, 0, 1, 0), [(1, 1, 3), (2, 2, 2), (4, 4, 1)]),
        _open("Cmaj7_open", "C", "maj7", (None, 3, 2, 0, 0, 0), [(1, 1, 3), (2, 2, 2)]),
        _open("C7_open", "C", "7", (None, 3, 2, 3, 1, 0), [(1, 1, 3), (2, 2, 2), (3, 3, 3), (4, 4, 1)]),
        _open("Cadd9_open", "C", "add9", (None, 3, 2, 0, 3, 0), [(1, 1, 3), (2, 2, 2), (4, 4, 3)]),
        _open(
            "Csus4_open",
            "C",
            "sus4",
            (None, 3, 3, 0, 1, 1),
            [(1, 1, 3), (2, 2, 3), (4, 5, 1, 1)],
            barre=Barre(4, 5, 1, 1),
        ),
        # --- Ré ---
        _open("D_open", "D", "", (None, None, 0, 2, 3, 2), [(3, 3, 2), (4, 4, 3), (5, 5, 2)]),
        _open("Dm_open", "D", "m", (None, None, 0, 2, 3, 1), [(3, 3, 2), (4, 4, 3), (5, 5, 1)]),
        _open("D7_open", "D", "7", (None, None, 0, 2, 1, 2), [(3, 3, 2), (4, 4, 1), (5, 5, 2)]),
        _open(
            "Dmaj7_open",
            "D",
            "maj7",
            (None, None, 0, 2, 2, 2),
            [(3, 5, 2, 1)],
            barre=Barre(3, 5, 2, 1),
        ),
        _open(
            "Dm7_open",
            "D",
            "m7",
            (None, None, 0, 2, 1, 1),
            [(3, 3, 2), (4, 5, 1, 1)],
            barre=Barre(4, 5, 1, 1),
        ),
        _open("Dsus2_open", "D", "sus2", (None, None, 0, 2, 3, 0), [(3, 3, 2), (4, 4, 3)]),
        _open("Dsus4_open", "D", "sus4", (None, None, 0, 2, 3, 3), [(3, 3, 2), (4, 5, 3)]),
        _open("D6_open", "D", "6", (None, None, 0, 2, 0, 2), [(3, 3, 2), (5, 5, 2)]),
        # --- Mi ---
        _open("E_open", "E", "", (0, 2, 2, 1, 0, 0), [(1, 1, 2), (2, 2, 2), (3, 3, 1)]),
        _open("Em_open", "E", "m", (0, 2, 2, 0, 0, 0), [(1, 1, 2), (2, 2, 2)]),
        _open("E7_open", "E", "7", (0, 2, 0, 1, 0, 0), [(1, 1, 2), (3, 3, 1)]),
        _open("Emaj7_open", "E", "maj7", (0, 2, 1, 1, 0, 0), [(1, 1, 2), (2, 3, 1)]),
        _open("Em7_open", "E", "m7", (0, 2, 0, 0, 0, 0), [(1, 1, 2)]),
        _open("Esus4_open", "E", "sus4", (0, 2, 2, 2, 0, 0), [(1, 3, 2)]),
        _open("Eadd9_open", "E", "add9", (0, 2, 4, 1, 0, 0), [(1, 1, 2), (2, 2, 4), (3, 3, 1)]),
        _open("E6_open", "E", "6", (0, 2, 2, 1, 2, 0), [(1, 1, 2), (2, 2, 2), (3, 3, 1), (4, 4, 2)]),
        # --- Sol ---
        _open("G_open", "G", "", (3, 2, 0, 0, 0, 3), [(0, 0, 3), (1, 1, 2), (5, 5, 3)]),
        _open("G_open_b", "G", "", (3, 2, 0, 0, 3, 3), [(0, 0, 3), (1, 1, 2), (4, 5, 3)]),
        _open("G7_open", "G", "7", (3, 2, 0, 0, 0, 1), [(0, 0, 3), (1, 1, 2), (5, 5, 1)]),
        _open("Gmaj7_open", "G", "maj7", (3, 2, 0, 0, 0, 2), [(0, 0, 3), (1, 1, 2), (5, 5, 2)]),
        _open("G6_open", "G", "6", (3, 2, 0, 0, 0, 0), [(0, 0, 3), (1, 1, 2)]),
        _open("Gsus4_open", "G", "sus4", (3, 3, 0, 0, 1, 3), [(0, 0, 3), (1, 1, 3), (4, 4, 1), (5, 5, 3)]),
        _open("Gsus2_open", "G", "sus2", (3, 0, 0, 0, 3, 3), [(0, 0, 3), (4, 5, 3)]),
        # --- Lá ---
        _open("A_open", "A", "", (None, 0, 2, 2, 2, 0), [(2, 4, 2)]),
        _open("Am_open", "A", "m", (None, 0, 2, 2, 1, 0), [(2, 2, 2), (3, 3, 2), (4, 4, 1)]),
        _open("A7_open", "A", "7", (None, 0, 2, 0, 2, 0), [(2, 2, 2), (4, 4, 2)]),
        _open("Amaj7_open", "A", "maj7", (None, 0, 2, 1, 2, 0), [(2, 2, 2), (3, 3, 1), (4, 4, 2)]),
        _open("Am7_open", "A", "m7", (None, 0, 2, 0, 1, 0), [(2, 2, 2), (4, 4, 1)]),
        _open("Asus2_open", "A", "sus2", (None, 0, 2, 2, 0, 0), [(2, 3, 2)]),
        _open("Asus4_open", "A", "sus4", (None, 0, 2, 2, 3, 0), [(2, 3, 2), (4, 4, 3)]),
        _open("A6_open", "A", "6", (None, 0, 2, 2, 2, 2), [(2, 5, 2)]),
        _open("B7_open", "B", "7", (None, 2, 1, 2, 0, 2), [(1, 1, 2), (2, 2, 1), (3, 3, 2), (5, 5, 2)]),
    ]


# Formas móveis com pestana na 6ª corda (modelo de Mi).
_E_SPECS: tuple[tuple[str, str, tuple[int, int, int, int, int, int], tuple[tuple[int, int, int], ...]], ...] = (
    ("maj", "", (0, 2, 2, 1, 0, 0), ((1, 1, 2), (2, 2, 2), (3, 3, 1))),
    ("min", "m", (0, 2, 2, 0, 0, 0), ((1, 2, 2),)),
    ("7", "7", (0, 2, 0, 1, 0, 0), ((1, 1, 2), (3, 3, 1))),
    ("m7", "m7", (0, 2, 0, 0, 0, 0), ((1, 1, 2),)),
    ("maj7", "maj7", (0, 2, 1, 1, 0, 0), ((1, 1, 2), (2, 3, 1))),
    ("sus4", "sus4", (0, 2, 2, 2, 0, 0), ((1, 3, 2),)),
)

# Formas móveis com pestana na 5ª corda (modelo de Lá); a 6ª corda fica abafada.
_A_SPECS: tuple[tuple[str, str, tuple[int, int, int, int, int, int], tuple[tuple[int, int, int], ...]], ...] = (
    ("maj", "", (None, 0, 2, 2, 2, 0), ((2, 4, 2),)),
    ("min", "m", (None, 0, 2, 2, 1, 0), ((2, 3, 2), (4, 4, 1))),
    ("7", "7", (None, 0, 2, 0, 2, 0), ((2, 2, 2), (4, 4, 2))),
    ("m7", "m7", (None, 0, 2, 0, 1, 0), ((2, 2, 2), (4, 4, 1))),
    ("maj7", "maj7", (None, 0, 2, 1, 2, 0), ((2, 2, 2), (3, 3, 1), (4, 4, 2))),
    ("sus2", "sus2", (None, 0, 2, 2, 0, 0), ((2, 3, 2),)),
    ("sus4", "sus4", (None, 0, 2, 2, 3, 0), ((2, 3, 2), (4, 4, 3))),
    ("6", "6", (None, 0, 2, 2, 2, 2), ((2, 5, 2),)),
)


def _barre_shapes() -> list[ChordShape]:
    shapes: list[ChordShape] = []
    for fret in range(1, 11):
        root = _E_ROOTS[fret]
        for key, quality, rel, extras in _E_SPECS:
            frets = tuple(None if value is None else value + fret for value in rel)
            groups: list[FingerGroup] = [FingerGroup(0, 5, fret, 1)]
            for first, last, offset in extras:
                groups.append(FingerGroup(first, last, fret + offset))
            shapes.append(
                ChordShape(
                    id=f"E{fret}_{key}",
                    root=root,
                    quality=quality,
                    frets=frets,  # type: ignore[arg-type]
                    groups=tuple(groups),
                    barre=Barre(0, 5, fret, 1),
                    position="barre",
                )
            )
    for fret in range(1, 10):
        root = _A_ROOTS[fret]
        for key, quality, rel, extras in _A_SPECS:
            frets = tuple(None if value is None else value + fret for value in rel)
            groups = [FingerGroup(1, 5, fret, 1)]
            for first, last, offset in extras:
                groups.append(FingerGroup(first, last, fret + offset))
            shapes.append(
                ChordShape(
                    id=f"A{fret}_{key}",
                    root=root,
                    quality=quality,
                    frets=frets,  # type: ignore[arg-type]
                    groups=tuple(groups),
                    barre=Barre(1, 5, fret, 1),
                    position="barre",
                )
            )
    return shapes


def build_library() -> tuple[ChordShape, ...]:
    library = (*_open_shapes(), *_barre_shapes())
    seen: set[str] = set()
    for shape in library:
        if shape.id in seen:
            raise ValueError(f"ID de acorde duplicado: {shape.id}")
        seen.add(shape.id)
        if len(shape.frets) != 6:
            raise ValueError(f"{shape.id}: são necessárias 6 cordas.")
        for fret in shape.frets:
            if fret is not None and not (0 <= fret <= MAX_SHAPE_FRET):
                raise ValueError(f"{shape.id}: casa fora do intervalo 0..{MAX_SHAPE_FRET}.")
    return library


DEFAULT_LIBRARY: tuple[ChordShape, ...] = build_library()
BY_ID: dict[str, ChordShape] = {shape.id: shape for shape in DEFAULT_LIBRARY}


def get_shape(shape_id: str) -> ChordShape:
    try:
        return BY_ID[shape_id]
    except KeyError as exc:
        raise KeyError(f"Acorde desconhecido: {shape_id}") from exc


def find_open_shape(name: str) -> ChordShape:
    """Primeira forma aberta com o nome pedido (usada no modo demonstração)."""

    for shape in DEFAULT_LIBRARY:
        if shape.position == "open" and shape.name == name:
            return shape
    raise KeyError(f"Sem forma aberta para {name}")


def find_shape(shape_id: str) -> ChordShape | None:
    return BY_ID.get(shape_id)


__all__ = [
    "Barre",
    "ChordShape",
    "DEFAULT_LIBRARY",
    "FingerGroup",
    "MAX_SHAPE_FRET",
    "build_library",
    "find_open_shape",
    "find_shape",
    "get_shape",
]
