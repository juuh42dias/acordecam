import math

import pytest

from acordecam.vision.calibration import (
    Calibration,
    CalibrationError,
    FretboardMapper,
    fret_to_t,
    t_to_fret,
)
from tests.helpers import PERSPECTIVE_CALIBRATION, RECT_CALIBRATION


def test_homography_roundtrip_on_rectified_neck():
    mapper = FretboardMapper(Calibration.from_mapping(RECT_CALIBRATION))
    for u, t in [(0.0, 0.0), (5.0, 0.0), (2.5, 0.37), (5.0, 1.0), (-0.2, 1.1), (3.1, 0.8)]:
        x, y = mapper.canonical_to_image(u, t)
        u2, t2 = mapper.image_to_canonical((x, y))
        assert u2 == pytest.approx(u, abs=1e-9)
        assert t2 == pytest.approx(t, abs=1e-9)


def test_quad_corners_map_to_canonical_corners():
    mapper = FretboardMapper(Calibration.from_mapping(PERSPECTIVE_CALIBRATION))
    expected = {
        "nut_low": (0.0, 0.0),
        "nut_high": (5.0, 0.0),
        "twelfth_low": (0.0, 1.0),
        "twelfth_high": (5.0, 1.0),
    }
    for name, target in expected.items():
        u, t = mapper.image_to_canonical(PERSPECTIVE_CALIBRATION[name])
        assert u == pytest.approx(target[0], abs=1e-8)
        assert t == pytest.approx(target[1], abs=1e-8)


def test_fret_positions_follow_the_twelfth_root():
    assert fret_to_t(0) == pytest.approx(0.0)
    assert fret_to_t(12) == pytest.approx(1.0)
    assert fret_to_t(5) == pytest.approx(2 * (1 - 2 ** (-5 / 12)))
    assert fret_to_t(7) > fret_to_t(5)
    for fret in range(1, 13):
        assert t_to_fret(fret_to_t(fret)) == pytest.approx(fret, abs=1e-9)
    assert t_to_fret(0.0) == 0.0
    assert t_to_fret(1.2) > 12.0


def test_overlay_has_six_strings_twelve_frets_and_matrix():
    mapper = FretboardMapper(Calibration.from_mapping(RECT_CALIBRATION))
    overlay = mapper.overlay(12)
    assert overlay["unit"] == "normalized"
    assert overlay["max_fret"] == 12
    assert len(overlay["strings"]) == 6
    assert [s["string"] for s in overlay["strings"]] == [6, 5, 4, 3, 2, 1]
    assert [s["name"] for s in overlay["strings"]] == ["E", "A", "D", "G", "B", "e"]
    assert len(overlay["frets"]) == 12
    assert [f["fret"] for f in overlay["frets"]] == list(range(1, 13))
    assert len(overlay["dots"]) == 6
    assert len(overlay["bounds"]) == 4
    assert len(overlay["matrix"]) == 3 and all(len(row) == 3 for row in overlay["matrix"])
    # A 12ª casa termina exatamente na linha de referência calibrada (x=0.92).
    for string in overlay["strings"]:
        assert string["points"][1][0] == pytest.approx(0.92, abs=1e-4)
    for value in overlay["matrix"][0]:
        assert math.isfinite(value)


def test_overlay_normalizes_string_direction():
    mapper = FretboardMapper(Calibration.from_mapping(RECT_CALIBRATION))
    points = mapper.overlay(12)["strings"]
    low_e = points[0]["points"]
    high_e = points[-1]["points"]
    # Em coordenadas normalizadas, y cresce para baixo; a 6ª corda fica embaixo.
    assert low_e[0][1] > high_e[0][1]


def test_invalid_calibrations_are_rejected():
    with pytest.raises(CalibrationError):
        Calibration.from_mapping(
            {"nut_low": (0.1, 0.1), "nut_high": (0.1, 0.1), "twelfth_low": (0.1, 0.1), "twelfth_high": (0.1, 0.1)}
        ).validate()

    crossed = Calibration(
        nut_low=(0.1, 0.2),
        nut_high=(0.1, 0.8),
        twelfth_low=(0.9, 0.8),
        twelfth_high=(0.9, 0.2),
    )
    with pytest.raises(CalibrationError, match="cruzados"):
        crossed.validate()

    tiny = Calibration(
        nut_low=(0.5, 0.52),
        nut_high=(0.5, 0.48),
        twelfth_low=(0.54, 0.52),
        twelfth_high=(0.54, 0.48),
    )
    with pytest.raises(CalibrationError):
        tiny.validate()

    with pytest.raises(CalibrationError):
        Calibration.from_mapping({"nut_low": (0.1,), "nut_high": (0.2, 0.2), "twelfth_low": (0.3, 0.3), "twelfth_high": (0.4, 0.4)})


def test_calibration_dict_roundtrip():
    cal = Calibration.from_mapping(PERSPECTIVE_CALIBRATION)
    assert Calibration.from_mapping(cal.to_dict()) == cal
    with pytest.raises(CalibrationError):
        Calibration.from_mapping("não é um objeto")
