"""Compara as pontas dos dedos com a biblioteca de acordes e devolve o ranking."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence

from .library import DEFAULT_LIBRARY, ChordShape, FingerGroup

# Parâmetros do casamento geométrico (ajustados nos testes de cenários).
FRET_TOLERANCE = 0.62  # casas de diferença máxima entre a ponta do dedo e o alvo
SINGLE_STRING_MARGIN = 0.6  # desvio máximo, em cordas, para um alvo de uma corda
MULTI_STRING_MARGIN = 0.85  # folga extra nas pontas de pestanas/mini-pestanas
MINI_BARRE_TIP_MARGIN = 0.35  # a ponta do dedo deve chegar perto da última corda do grupo

_WEIGHT_FRET = 1.45
_WEIGHT_STRING = 1.2
_EXTRA_OBS_PENALTY = 1.5
_UNCOVERED_SINGLE = 1.5
_UNCOVERED_MINI_INDEX = 1.75
_UNCOVERED_BARRE = 2.4
_FINGER_PENALTY_SINGLE = 0.3
_FINGER_PENALTY_MINI = 0.55
_FINGER_PENALTY_BARRE = 1.1
_MINI_BARRE_BASE = 0.35
_MINI_BARRE_PER_EXTRA_STRING = 0.12
_QUALITY_PRIOR = {"5": 0.35, "6": 0.22, "add9": 0.05}
_POSITION_PRIOR = {"open": 0.0, "barre": 0.05}
_NULL_BASE = 1.35
_NULL_PER_OBS = 1.25
_CONF_CAP_BASE = 0.75
_CONF_CAP_STEP = 0.125
_CONF_MARGIN_CENTER = 0.12
_CONF_MARGIN_SCALE = 0.3
_CONF_FIT_SLOPE = 0.5


@dataclass(frozen=True)
class ChordMatch:
    shape: ChordShape
    cost: float
    confidence: float


def _obs_base_cost(obs, group: FingerGroup, single: bool, max_out: float) -> float | None:
    df = abs(obs.fret_cont - group.fret)
    if df > FRET_TOLERANCE:
        return None
    if single:
        du = abs(obs.u - group.first)
    else:
        du = max(0.0, group.first - obs.u, obs.u - group.last)
    if du > max_out:
        return None
    return _WEIGHT_FRET * (df / 0.6) ** 2 + _WEIGHT_STRING * (du / max_out) ** 2


def _clamped_string(u: float) -> int:
    return max(0, min(5, int(round(u))))


def _group_covered_subsets(group: FingerGroup, observations: Sequence, n: int) -> list[tuple[int, float]]:
    """Subconjuntos de dedos que conseguem cobrir o grupo, com o custo de cada um.

    - Largura 1: exatamente um dedo na corda.
    - Pestana principal (largura >= 5): um dedo (o indicador) deitado sobre as cordas.
    - Largura 2..4: ou todos os dedos nas cordas do grupo, ou um único dedo
      funcionando como mini-pestana, com a ponta chegando à última corda do grupo.
    """

    width = group.width
    if width == 1:
        max_out = SINGLE_STRING_MARGIN
    else:
        max_out = MULTI_STRING_MARGIN
    base_costs: list[float | None] = [_obs_base_cost(obs, group, width == 1, max_out) for obs in observations]
    options: dict[int, float] = {}

    def add(mask: int, cost: float) -> None:
        if cost < options.get(mask, math.inf):
            options[mask] = cost

    if width == 1:
        for i, obs in enumerate(observations):
            base = base_costs[i]
            if base is None:
                continue
            if group.finger is not None and obs.finger != group.finger:
                base += _FINGER_PENALTY_SINGLE
            add(1 << i, base)
        return list(options.items())

    if width >= 5:
        for i, obs in enumerate(observations):
            base = base_costs[i]
            if base is None:
                continue
            # A ponta do indicador costuma aparecer na 1ª corda ou um pouco além dela.
            if obs.u < group.last - 0.2:
                # Ainda pode ser o indicador num ponto anterior da pestana; aceitamos com custo extra.
                base += 0.45
            if group.finger is not None and obs.finger != group.finger:
                base += _FINGER_PENALTY_BARRE
            add(1 << i, base)
        return list(options.items())

    # 2 <= largura <= 4
    required_strings = set(range(group.first, group.last + 1))
    mini_prior = _MINI_BARRE_BASE + _MINI_BARRE_PER_EXTRA_STRING * (width - 2)
    for mask in range(1, 1 << n):
        size = mask.bit_count()
        if size == width:
            indices = [i for i in range(n) if mask & (1 << i)]
            strings = {_clamped_string(observations[i].u) for i in indices}
            if strings != required_strings:
                continue
            total = 0.0
            valid = True
            for i in indices:
                base = base_costs[i]
                if base is None:
                    valid = False
                    break
                if group.finger is not None and observations[i].finger != group.finger:
                    base += _FINGER_PENALTY_SINGLE
                total += base
            if valid:
                add(mask, total)
        elif size == 1:
            i = (mask & -mask).bit_length() - 1
            base = base_costs[i]
            if base is None:
                continue
            obs = observations[i]
            if obs.u < group.last - MINI_BARRE_TIP_MARGIN:
                continue
            total = base + mini_prior
            if group.finger is not None and obs.finger != group.finger:
                total += _FINGER_PENALTY_MINI
            add(mask, total)
    return list(options.items())


def shape_cost(shape: ChordShape, observations: Sequence) -> float:
    """Custo mínimo de explicar todas as pontas de dedo com a forma do acorde."""

    n = len(observations)
    if n == 0:
        return math.inf
    dp: dict[int, float] = {0: 0.0}
    for group in shape.groups:
        if group.width >= 5:
            uncovered = _UNCOVERED_BARRE
        elif group.width > 1 and group.finger == 1:
            uncovered = _UNCOVERED_MINI_INDEX
        else:
            uncovered = _UNCOVERED_SINGLE
        subsets = _group_covered_subsets(group, observations, n)
        new_dp: dict[int, float] = {}
        for mask, base in dp.items():
            candidate = base + uncovered
            if candidate < new_dp.get(mask, math.inf):
                new_dp[mask] = candidate
            for sub, sub_cost in subsets:
                if mask & sub:
                    continue
                new_mask = mask | sub
                candidate = base + sub_cost
                if candidate < new_dp.get(new_mask, math.inf):
                    new_dp[new_mask] = candidate
        dp = new_dp

    best = math.inf
    for used_mask, base in dp.items():
        total = base + _EXTRA_OBS_PENALTY * (n - used_mask.bit_count())
        if total < best:
            best = total
    return best + _QUALITY_PRIOR.get(shape.quality, 0.0) + _POSITION_PRIOR.get(shape.position, 0.0)


def match_chords(
    observations: Sequence,
    library: Sequence[ChordShape] = DEFAULT_LIBRARY,
    *,
    top_k: int | None = None,
) -> list[ChordMatch]:
    """Devolve os acordes ordenados do menor para o maior custo.

    Formas diferentes com o mesmo nome (por exemplo, duas posições de Sol maior)
    são agrupadas: vale a de menor custo. A confiança é a probabilidade
    aproximada do nome entre as formas da biblioteca e uma hipótese "sem acorde".
    """

    n = len(observations)
    if n == 0:
        return []

    best_by_name: dict[str, tuple[ChordShape, float]] = {}
    for shape in library:
        cost = shape_cost(shape, observations)
        current = best_by_name.get(shape.name)
        if current is None or cost < current[1] - 1e-12:
            best_by_name[shape.name] = (shape, cost)

    if not best_by_name:
        return []

    ordered = sorted(best_by_name.items(), key=lambda item: (item[1][1], item[0]))
    best_name, (best_shape, best_cost) = ordered[0]
    second_cost = ordered[1][1][1] if len(ordered) > 1 else math.inf
    null_cost = _NULL_BASE + _NULL_PER_OBS * n
    competitor_cost = min(second_cost, null_cost)

    # Ajuste absoluto: o custo ideal cresce com o número de dedos observados.
    ideal_cost = 0.22 * n + 0.08
    excess = max(0.0, best_cost - ideal_cost)
    fit = 1.0 / (1.0 + _CONF_FIT_SLOPE * excess)
    # Margem contra a segunda hipótese (ou contra "nenhum acorde").
    margin = competitor_cost - best_cost
    relative = 1.0 / (1.0 + math.exp(-(margin - _CONF_MARGIN_CENTER) / _CONF_MARGIN_SCALE))
    cap = min(1.0, _CONF_CAP_BASE + _CONF_CAP_STEP * n)
    top_confidence = max(0.0, min(1.0, cap * fit * relative))

    results: list[ChordMatch] = []
    for index, (name, (shape, cost)) in enumerate(ordered):
        if index == 0:
            confidence = top_confidence
        else:
            # Alternativas decaem conforme se afastam do melhor custo.
            confidence = top_confidence * 0.8 * math.exp(-(cost - best_cost) / 0.45)
        results.append(
            ChordMatch(
                shape=shape,
                cost=round(cost, 4),
                confidence=round(max(0.0, min(1.0, confidence)), 4),
            )
        )
        if top_k is not None and len(results) >= top_k:
            break
    return results


__all__ = ["ChordMatch", "FRET_TOLERANCE", "match_chords", "shape_cost"]
