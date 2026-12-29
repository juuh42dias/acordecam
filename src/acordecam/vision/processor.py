"""Pipeline por quadro: mão → dedos no braço → acorde cru → acorde estável."""

from __future__ import annotations

import math
import time
from typing import Any, Protocol, Sequence

from ..music.library import DEFAULT_LIBRARY, ChordShape
from ..music.matcher import ChordMatch, match_chords
from ..music.namer import DEFAULT_TUNING_ID, full_name_pt, get_tuning, transpose_name
from ..music.stabilizer import ChordStabilizer, StableChord
from .calibration import MAX_FRET, Calibration, FretboardMapper
from .fingers import FingerObservation, extract_fingertips
from .hand_tracker import HandDetection


class TrackerProtocol(Protocol):
    def detect(self, rgb_image: Any) -> list[HandDetection]: ...


class VisionProcessor:
    """Processa quadros de uma conexão. Guarda calibração, afinação e estabilizador."""

    def __init__(
        self,
        tracker: TrackerProtocol,
        *,
        library: Sequence[ChordShape] = DEFAULT_LIBRARY,
        stabilizer: ChordStabilizer | None = None,
        max_fret: int = MAX_FRET,
    ) -> None:
        self._tracker = tracker
        self._library = tuple(library)
        self._by_id: dict[str, ChordShape] = {shape.id: shape for shape in self._library}
        self._stabilizer = stabilizer or ChordStabilizer()
        self._max_fret = max_fret
        self._calibration: Calibration | None = None
        self._mapper: FretboardMapper | None = None
        self._tuning_id: str = DEFAULT_TUNING_ID
        self._frame_seq = 0
        self._latency_ema_ms: float | None = None

    @property
    def calibration(self) -> Calibration | None:
        return self._calibration

    @property
    def tuning_id(self) -> str:
        return self._tuning_id

    @property
    def stabilizer(self) -> ChordStabilizer:
        return self._stabilizer

    def configure(self, calibration: Any, tuning_id: str = DEFAULT_TUNING_ID) -> dict[str, Any]:
        """Aplica calibração e afinação; reinicia o estabilizador e devolve a grade do braço."""

        calibration_obj = Calibration.from_mapping(calibration)
        mapper = FretboardMapper(calibration_obj)
        get_tuning(tuning_id)
        self._calibration = calibration_obj
        self._mapper = mapper
        self._tuning_id = tuning_id
        self._stabilizer.reset()
        return mapper.overlay(self._max_fret)

    def reset_stabilizer(self) -> None:
        self._stabilizer.reset()

    def _select_hand(
        self, detections: Sequence[HandDetection], mapper: FretboardMapper
    ) -> tuple[HandDetection | None, list[FingerObservation]]:
        best_hand: HandDetection | None = None
        best_obs: list[FingerObservation] = []
        best_key: tuple[int, float, float] | None = None
        for hand in detections:
            obs = extract_fingertips(hand.landmarks, mapper, max_fret=self._max_fret)
            key = (len(obs), sum(item.confidence for item in obs), hand.score)
            if best_key is None or key > best_key:
                best_key = key
                best_hand = hand
                best_obs = obs
        return best_hand, best_obs

    def _present_shape(self, shape: ChordShape, confidence: float, **extra: Any) -> dict[str, Any]:
        offset = get_tuning(self._tuning_id).semitone_offset
        display_name = transpose_name(shape.name, offset)
        payload: dict[str, Any] = {
            "id": shape.id,
            "standard_name": shape.name,
            "name": display_name,
            "full_name": full_name_pt(display_name),
            "frets": list(shape.frets),
            "barre": shape.barre_dict(),
            "position": shape.position,
            "confidence": round(max(0.0, min(1.0, float(confidence))), 3),
        }
        payload.update(extra)
        return payload

    def process_frame(
        self,
        image_bgr: Any,
        *,
        frame_id: int | None = None,
        now_ms: float | None = None,
    ) -> dict[str, Any]:
        if self._mapper is None:
            raise RuntimeError("Calibração ainda não configurada.")
        start = time.perf_counter()
        if now_ms is None:
            now_ms = time.monotonic() * 1000.0
        if frame_id is None:
            frame_id = self._frame_seq
        self._frame_seq += 1

        height, width = int(image_bgr.shape[0]), int(image_bgr.shape[1])
        rgb = image_bgr[:, :, ::-1]
        detections = self._tracker.detect(rgb)
        hand, obs = self._select_hand(detections, self._mapper)

        matches: list[ChordMatch] = match_chords(obs, self._library) if obs else []
        raw_match = matches[0] if matches else None
        raw_payload: dict[str, Any] | None = None
        if raw_match is not None:
            raw_payload = self._present_shape(raw_match.shape, raw_match.confidence, cost=raw_match.cost)

        stable: StableChord | None = self._stabilizer.update(
            raw_match.shape.id if raw_match is not None else None,
            raw_match.confidence if raw_match is not None else 0.0,
            float(now_ms),
        )
        stable_payload: dict[str, Any] | None = None
        if stable is not None:
            shape = self._by_id.get(stable.shape_id)
            if shape is not None:
                stable_payload = self._present_shape(
                    shape,
                    stable.confidence,
                    epoch=stable.epoch,
                    held_ms=round(stable.held_ms(float(now_ms)), 1),
                )

        hand_payload: dict[str, Any] | None = None
        if hand is not None:
            hand_payload = {
                "label": hand.label,
                "score": round(float(hand.score), 3),
                "landmarks": [[round(x, 4), round(y, 4)] for x, y, _ in hand.landmarks],
                "in_neck": bool(obs),
            }

        if stable_payload is not None:
            state = "holding"
        elif hand is None:
            state = "listening"
        elif not obs:
            state = "off_neck"
        elif raw_payload is not None:
            state = "forming"
        else:
            state = "listening"

        candidates = [
            {
                "id": match.shape.id,
                "name": transpose_name(match.shape.name, get_tuning(self._tuning_id).semitone_offset),
                "full_name": full_name_pt(
                    transpose_name(match.shape.name, get_tuning(self._tuning_id).semitone_offset)
                ),
                "confidence": match.confidence,
            }
            for match in matches[:3]
        ]

        elapsed_ms = (time.perf_counter() - start) * 1000.0
        if self._latency_ema_ms is None:
            self._latency_ema_ms = elapsed_ms
        else:
            self._latency_ema_ms = self._latency_ema_ms * 0.85 + elapsed_ms * 0.15

        return {
            "type": "frame",
            "frame_id": frame_id,
            "ts_ms": round(float(now_ms), 1),
            "width": width,
            "height": height,
            "hand": hand_payload,
            "fingers": [item.to_dict() for item in obs],
            "raw": raw_payload,
            "candidates": candidates,
            "stable": stable_payload,
            "state": state,
            "latency_ms": round(self._latency_ema_ms, 1),
        }


__all__ = ["TrackerProtocol", "VisionProcessor"]
