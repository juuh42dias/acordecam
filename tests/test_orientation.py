"""O reconhecimento não depende de como o braço aparece na câmera."""

import numpy as np
import pytest

from acordecam.music.library import get_shape
from acordecam.vision.calibration import Calibration, FretboardMapper
from acordecam.vision.hand_tracker import HandDetection
from acordecam.vision.processor import VisionProcessor
from tests.helpers import RECT_CALIBRATION, FakeTracker, landmarks_for_obs, synth_observations

# Braço na vertical, pestana em cima, 12ª casa embaixo (câmera girada 90°).
VERTICAL_CALIBRATION = {
    "nut_low": [0.35, 0.15],
    "nut_high": [0.65, 0.15],
    "twelfth_low": [0.38, 0.83],
    "twelfth_high": [0.62, 0.83],
}

# Mesmo braço de ponta-cabeça (rotação de 180°).
UPSIDE_DOWN_CALIBRATION = {
    "nut_low": [0.80, 0.28],
    "nut_high": [0.79, 0.64],
    "twelfth_low": [0.18, 0.31],
    "twelfth_high": [0.20, 0.62],
}

# Câmera espelhada na horizontal: pestana à direita e 6ª corda em cima.
MIRRORED_CALIBRATION = {
    "nut_low": [0.80, 0.36],
    "nut_high": [0.79, 0.72],
    "twelfth_low": [0.18, 0.38],
    "twelfth_high": [0.20, 0.69],
}


@pytest.mark.parametrize(
    "calibration",
    [RECT_CALIBRATION, VERTICAL_CALIBRATION, UPSIDE_DOWN_CALIBRATION, MIRRORED_CALIBRATION],
    ids=["normal", "vertical", "de-cabeca-para-baixo", "espelhado"],
)
@pytest.mark.parametrize("shape_id,expected", [("Am_open", "Am"), ("G_open", "G"), ("E1_maj", "F"), ("C_open", "C")])
def test_chord_is_recognised_in_any_neck_orientation(calibration, shape_id, expected):
    mapper = FretboardMapper(Calibration.from_mapping(calibration))
    observations = synth_observations(get_shape(shape_id))
    landmarks = landmarks_for_obs(mapper, observations)
    tracker = FakeTracker([HandDetection(landmarks=tuple(landmarks), label="Left", score=0.98)])
    processor = VisionProcessor(tracker)
    processor.configure(calibration, "standard")
    result = processor.process_frame(np.zeros((80, 120, 3), dtype=np.uint8), now_ms=0.0)
    assert result["raw"] is not None
    assert result["raw"]["standard_name"] == expected
    assert result["raw"]["name"] == expected
    assert result["raw"]["confidence"] >= 0.45
    assert len(result["fingers"]) == len(observations)


def test_mirrored_calibration_still_maps_fretboard_canonically():
    mapper = FretboardMapper(Calibration.from_mapping(MIRRORED_CALIBRATION))
    # A 6ª corda (u=0) deve ficar na parte de cima da imagem espelhada; a 1ª (u=5) embaixo.
    _, low_y = mapper.canonical_to_image(0.0, 0.5)
    _, high_y = mapper.canonical_to_image(5.0, 0.5)
    assert low_y < high_y
    # A pestana (t=0) fica à direita e a 12ª casa (t=1) à esquerda.
    nut_x, _ = mapper.canonical_to_image(2.5, 0.0)
    twelfth_x, _ = mapper.canonical_to_image(2.5, 1.0)
    assert nut_x > twelfth_x
