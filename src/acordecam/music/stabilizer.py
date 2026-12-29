"""Estabilização temporal: só troca de acorde quando a mão sustenta a nova forma."""

from __future__ import annotations

import math
from dataclasses import dataclass

DEFAULT_HOLD_MS = 420.0
DEFAULT_SWITCH_MS = 620.0
DEFAULT_RELEASE_MS = 950.0
DEFAULT_MIN_CONFIDENCE = 0.4
DEFAULT_DECAY_TAU_MS = 260.0


@dataclass
class StableChord:
    shape_id: str
    epoch: int
    since_ms: float
    confidence: float

    def held_ms(self, now_ms: float) -> float:
        return max(0.0, now_ms - self.since_ms)


class ChordStabilizer:
    """Filtro temporal baseado em evidência acumulada com decaimento exponencial.

    - Um acorde novo precisa ser sustentado por ``hold_ms`` para ser aceito.
    - Durante um acorde estável, a troca exige ``switch_ms`` de evidência do novo.
    - Sem nenhuma evidência válida por ``release_ms``, o acorde é solto. A próxima
      aquisição (mesmo que seja o mesmo acorde) recebe um novo ``epoch``.
    """

    def __init__(
        self,
        *,
        hold_ms: float = DEFAULT_HOLD_MS,
        switch_ms: float = DEFAULT_SWITCH_MS,
        release_ms: float = DEFAULT_RELEASE_MS,
        min_confidence: float = DEFAULT_MIN_CONFIDENCE,
        decay_tau_ms: float = DEFAULT_DECAY_TAU_MS,
    ) -> None:
        self.hold_ms = hold_ms
        self.switch_ms = switch_ms
        self.release_ms = release_ms
        self.min_confidence = min_confidence
        self.decay_tau_ms = decay_tau_ms
        self.reset()

    def reset(self) -> None:
        self._scores: dict[str, float] = {}
        self._ema: dict[str, float] = {}
        self._stable: StableChord | None = None
        self._candidate: str | None = None
        self._candidate_since: float | None = None
        self._last_valid_ts: float | None = None
        self._last_ts: float | None = None
        self._epoch = 0

    def update(self, shape_id: str | None, confidence: float, ts_ms: float) -> StableChord | None:
        dt = 0.0 if self._last_ts is None else max(0.0, ts_ms - self._last_ts)
        self._last_ts = ts_ms
        if dt > 0:
            decay = math.exp(-dt / self.decay_tau_ms)
            for key in list(self._scores):
                value = self._scores[key] * decay
                if value < 0.02:
                    del self._scores[key]
                else:
                    self._scores[key] = value

        valid = shape_id is not None and confidence >= self.min_confidence
        if valid and shape_id is not None:
            alpha = 1.0 - math.exp(-dt / self.decay_tau_ms) if dt > 0 else 0.45
            previous_ema = self._ema.get(shape_id, confidence)
            self._scores[shape_id] = self._scores.get(shape_id, 0.0) + confidence
            self._ema[shape_id] = previous_ema + alpha * (confidence - previous_ema)
            self._last_valid_ts = ts_ms

        # Libera o acorde atual se a mão sumiu por tempo suficiente.
        if self._stable is not None:
            if self._last_valid_ts is None or ts_ms - self._last_valid_ts >= self.release_ms:
                self._clear_after_release()
                return None

        candidate: str | None = None
        if self._scores:
            # Desempate determinístico: maior pontuação e depois o id.
            candidate = min(self._scores.items(), key=lambda item: (-item[1], item[0]))[0]
        if candidate != self._candidate:
            self._candidate = candidate
            self._candidate_since = ts_ms if candidate is not None else None

        recent_support = (
            valid
            or (self._last_valid_ts is not None and ts_ms - self._last_valid_ts <= 300.0)
        )

        if self._stable is not None:
            if (
                candidate is not None
                and candidate != self._stable.shape_id
                and self._candidate_since is not None
                and ts_ms - self._candidate_since >= self.switch_ms
                and recent_support
            ):
                self._acquire(candidate, ts_ms)
            else:
                self._stable.confidence = self._ema.get(self._stable.shape_id, self._stable.confidence)
            return self._snapshot(ts_ms)

        if (
            candidate is not None
            and self._candidate_since is not None
            and ts_ms - self._candidate_since >= self.hold_ms
            and recent_support
        ):
            self._acquire(candidate, ts_ms)
        return self._snapshot(ts_ms)

    def _acquire(self, shape_id: str, ts_ms: float) -> None:
        self._epoch += 1
        self._stable = StableChord(
            shape_id=shape_id,
            epoch=self._epoch,
            since_ms=ts_ms,
            confidence=self._ema.get(shape_id, 0.0),
        )

    def _clear_after_release(self) -> None:
        self._stable = None
        self._scores.clear()
        self._ema.clear()
        self._candidate = None
        self._candidate_since = None
        self._last_valid_ts = None

    def _snapshot(self, ts_ms: float) -> StableChord | None:
        if self._stable is None:
            return None
        return StableChord(
            shape_id=self._stable.shape_id,
            epoch=self._stable.epoch,
            since_ms=self._stable.since_ms,
            confidence=self._stable.confidence,
        )

    @property
    def current(self) -> StableChord | None:
        return None if self._stable is None else self._snapshot(self._last_ts or 0.0)


__all__ = ["ChordStabilizer", "StableChord"]
