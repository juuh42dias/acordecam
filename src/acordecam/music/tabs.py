"""Tablatura em texto: seis linhas, trastes e cordas abafadas."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Sequence

from .namer import DEFAULT_TUNING_ID, get_tuning

CELL_WIDTH = 6


@dataclass(frozen=True)
class TabEvent:
    name: str
    frets: tuple[int | None, ...]  # 6 posições, da 6ª para a 1ª corda

    @classmethod
    def from_mapping(cls, data: Any) -> "TabEvent":
        if not isinstance(data, dict):
            raise ValueError("Evento de tablatura inválido.")
        name = str(data.get("name", "")).strip()
        if not name:
            raise ValueError("Evento sem nome de acorde.")
        raw_frets = data.get("frets")
        if not isinstance(raw_frets, (list, tuple)) or len(raw_frets) != 6:
            raise ValueError(f"O acorde {name!r} precisa ter 6 posições de corda.")
        frets: list[int | None] = []
        for value in raw_frets:
            if value is None or value == "x" or value == "X":
                frets.append(None)
                continue
            try:
                fret = int(value)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Casa inválida em {name!r}: {value!r}") from exc
            if isinstance(value, float) and not value.is_integer():
                raise ValueError(f"Casa inválida em {name!r}: {value!r}")
            if not 0 <= fret <= 24:
                raise ValueError(f"Casa fora do intervalo em {name!r}: {fret}")
            frets.append(fret)
        return cls(name=name, frets=tuple(frets))


def _cell(fret: int | None) -> str:
    token = "x" if fret is None else str(fret)
    if len(token) == 1:
        body = "--" + token
    elif len(token) == 2:
        body = "-" + token
    else:
        body = token
    return body + "-" * (CELL_WIDTH - len(body))


def render_ascii(
    events: Sequence[TabEvent | dict[str, Any]],
    *,
    tuning_id: str = DEFAULT_TUNING_ID,
    per_system: int = 4,
    show_header: bool = True,
    title: str = "Tablatura — AcordeCam",
) -> str:
    """Renderiza a sequência de acordes como tablatura ASCII de seis linhas.

    A câmera reconhece a ordem dos acordes, não o ritmo; por isso não há hastes
    ou figuras de duração.
    """

    if per_system < 1:
        raise ValueError("per_system precisa ser pelo menos 1.")
    tuning = get_tuning(tuning_id)
    parsed: list[TabEvent] = [
        event if isinstance(event, TabEvent) else TabEvent.from_mapping(event) for event in events
    ]
    if not parsed:
        return "Tablatura vazia — toque alguns acordes para começar."

    labels = tuning.ascii_labels_high_to_low  # 1ª → 6ª corda
    label_width = max(len(label) for label in labels)
    prefix_width = label_width + 2

    blocks: list[str] = []
    for start in range(0, len(parsed), per_system):
        chunk = parsed[start : start + per_system]
        header = " " * prefix_width + "".join(event.name.center(CELL_WIDTH) for event in chunk)
        lines = [header.rstrip()]
        for row_index, label in enumerate(labels):
            string_index = 5 - row_index  # linha de cima = 1ª corda (índice 5)
            cells = "".join(_cell(event.frets[string_index]) + "|" for event in chunk)
            lines.append(f"{label:<{label_width}} |{cells}")
        blocks.append("\n".join(lines))

    body = "\n\n".join(blocks)
    if not show_header:
        return body
    header_lines = [
        title,
        f"Afinação: {tuning.label}",
        "Ordem dos acordes reconhecidos pela câmera; sem marcação de ritmo.",
    ]
    return "\n".join(header_lines) + "\n\n" + body + "\n"


__all__ = ["CELL_WIDTH", "TabEvent", "render_ascii"]
