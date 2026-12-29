import numpy as np
import pytest

from acordecam.music.library import get_shape
from acordecam.vision.calibration import CalibrationError, FretboardMapper
from acordecam.vision.hand_tracker import HandDetection
from acordecam.vision.processor import VisionProcessor
from tests.helpers import (
    PERSPECTIVE_CALIBRATION,
    RECT_CALIBRATION,
    FakeTracker,
    landmarks_for_obs,
    rect_mapper,
    synth_observations,
)


def detection_for(shape_or_obs, label="Left", score=0.98):
    mapper = rect_mapper()
    obs = shape_or_obs if isinstance(shape_or_obs, list) else synth_observations(shape_or_obs)
    return HandDetection(landmarks=tuple(landmarks_for_obs(mapper, obs)), label=label, score=score)


def blank_image():
    return np.zeros((48, 64, 3), dtype=np.uint8)


def test_configure_returns_overlay_and_rejects_bad_calibration():
    processor = VisionProcessor(FakeTracker())
    with pytest.raises(CalibrationError):
        processor.configure({"nut_low": (0.1, 0.1)}, "standard")
    overlay = processor.configure(PERSPECTIVE_CALIBRATION, "standard")
    assert overlay["max_fret"] == 12
    assert len(overlay["strings"]) == 6
    assert processor.calibration is not None


def test_process_requires_configuration():
    processor = VisionProcessor(FakeTracker())
    with pytest.raises(RuntimeError):
        processor.process_frame(blank_image(), now_ms=0.0)


def test_frame_pipeline_acquires_and_switches_chords():
    tracker = FakeTracker([detection_for(get_shape("C_open"))])
    processor = VisionProcessor(tracker)
    processor.configure(RECT_CALIBRATION, "standard")

    first = processor.process_frame(blank_image(), frame_id=7, now_ms=1000.0)
    assert first["type"] == "frame"
    assert first["frame_id"] == 7
    assert first["state"] == "forming"
    assert first["raw"]["name"] == "C"
    assert first["raw"]["full_name"] == "Dó maior"
    assert first["raw"]["frets"] == [None, 3, 2, 0, 1, 0]
    assert first["stable"] is None
    assert len(first["fingers"]) == 3
    assert first["fingers"][0]["name"] == "Indicador"
    assert len(first["hand"]["landmarks"]) == 21
    assert first["hand"]["in_neck"] is True

    stable_frame = None
    for t in (1100.0, 1200.0, 1300.0, 1400.0, 1500.0, 1600.0):
        result = processor.process_frame(blank_image(), now_ms=t)
        if result["stable"] is not None:
            stable_frame = (t, result)
            break
    assert stable_frame is not None
    timestamp, result = stable_frame
    assert result["state"] == "holding"
    assert result["stable"]["name"] == "C"
    assert result["stable"]["epoch"] == 1
    assert result["stable"]["held_ms"] >= 0.0

    # Troca para G sustenta por tempo suficiente e cria novo epoch.
    tracker.detections = [detection_for(get_shape("G_open"))]
    final = None
    for t in np.arange(timestamp + 100, timestamp + 1800, 100):
        result = processor.process_frame(blank_image(), now_ms=float(t))
        final = result
        if result["stable"] is not None and result["stable"]["name"] == "G":
            break
    assert final is not None and final["stable"]["name"] == "G"
    assert final["stable"]["epoch"] == 2
    assert final["raw"]["full_name"] == "Sol maior"


def test_transposed_names_with_half_step_down_tuning():
    tracker = FakeTracker([detection_for(get_shape("C_open"))])
    processor = VisionProcessor(tracker)
    processor.configure(RECT_CALIBRATION, "half_down")
    result = processor.process_frame(blank_image(), now_ms=0.0)
    assert result["raw"]["standard_name"] == "C"
    assert result["raw"]["name"] == "B"
    assert result["raw"]["full_name"] == "Si maior"
    assert result["raw"]["frets"] == [None, 3, 2, 0, 1, 0]


def test_picks_fretting_hand_among_two_detections():
    c_hand = detection_for(get_shape("C_open"), label="Left", score=0.6)
    # Mão direita perto do corpo, sem dedos no braço.
    mapper = rect_mapper()
    off_neck = [
        (0.98, 0.98, 0.0)
    ] * 21
    other = HandDetection(landmarks=tuple(off_neck), label="Right", score=0.99)
    tracker = FakeTracker([other, c_hand])
    processor = VisionProcessor(tracker)
    processor.configure(RECT_CALIBRATION, "standard")
    result = processor.process_frame(blank_image(), now_ms=0.0)
    assert result["raw"] is not None
    assert result["raw"]["name"] == "C"
    assert result["hand"]["label"] == "Left"
    assert len(result["fingers"]) == 3


def test_no_hand_and_hand_off_neck_states():
    tracker = FakeTracker([])
    processor = VisionProcessor(tracker)
    processor.configure(RECT_CALIBRATION, "standard")
    result = processor.process_frame(blank_image(), now_ms=0.0)
    assert result["state"] == "listening"
    assert result["raw"] is None and result["stable"] is None
    assert result["hand"] is None

    off_neck_points = tuple([(0.99, 0.99, 0.0)] * 21)
    tracker.detections = [HandDetection(landmarks=off_neck_points, label="Left", score=0.9)]
    result = processor.process_frame(blank_image(), now_ms=100.0)
    assert result["state"] == "off_neck"
    assert result["hand"] is not None and result["hand"]["in_neck"] is False
    assert result["fingers"] == []
    assert result["raw"] is None


def test_tuning_not_available_does_not_change_processor():
    processor = VisionProcessor(FakeTracker())
    processor.configure(RECT_CALIBRATION, "standard")
    with pytest.raises(ValueError):
        processor.configure(RECT_CALIBRATION, "drop_z")
    assert processor.tuning_id == "standard"


def test_processor_accepts_perspective_calibration_with_landmarks_in_image_space():
    from acordecam.vision.calibration import Calibration, FretboardMapper

    mapper = FretboardMapper(Calibration.from_mapping(PERSPECTIVE_CALIBRATION))
    obs = synth_observations(get_shape("Dmaj7_open"))
    det = HandDetection(landmarks=tuple(landmarks_for_obs(mapper, obs)), label="Left", score=0.95)
    tracker = FakeTracker([det])
    processor = VisionProcessor(tracker)
    processor.configure(PERSPECTIVE_CALIBRATION, "standard")
    result = processor.process_frame(blank_image(), now_ms=0.0)
    assert result["raw"] is not None
    assert result["raw"]["name"] == "Dmaj7"
    assert len(result["raw"]["frets"]) == 6
