import numpy as np
import pytest

from acordecam.vision.hand_tracker import DEFAULT_MODEL_PATH, HandTracker, ModelNotFoundError


def test_missing_model_raises_clear_error(tmp_path):
    with pytest.raises(ModelNotFoundError):
        HandTracker(tmp_path / "nao_existe.task")


def test_default_model_file_is_packaged():
    assert DEFAULT_MODEL_PATH.is_file()
    assert DEFAULT_MODEL_PATH.stat().st_size > 1_000_000


@pytest.mark.integration
def test_real_hand_landmarker_smoke_on_blank_image():
    tracker = HandTracker()
    try:
        image = np.zeros((240, 320, 3), dtype=np.uint8)
        detections = tracker.detect(image)
        assert detections == []
    finally:
        tracker.close()
