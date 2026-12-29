import pytest

from acordecam.vision.calibration import fret_to_t
from acordecam.vision.fingers import FINGERTIP_LANDMARKS, extract_fingertips
from tests.helpers import landmarks_for_obs, rect_mapper
from tests.helpers import Obs


def test_maps_fingertip_to_string_and_fret():
    mapper = rect_mapper()
    landmarks = landmarks_for_obs(mapper, [Obs(finger=1, u=2.08, fret_cont=2.86)])
    obs = extract_fingertips(landmarks, mapper)
    assert len(obs) == 1
    item = obs[0]
    assert item.finger == 1
    assert item.string == 2  # 4ª corda (Ré)
    assert 6 - item.string == 4
    assert item.fret == 3
    assert 0.5 < item.confidence <= 1.0


def test_index_finger_barre_may_overhang_high_e():
    mapper = rect_mapper()
    landmarks = landmarks_for_obs(mapper, [Obs(finger=1, u=5.34, fret_cont=1.15)])
    obs = extract_fingertips(landmarks, mapper)
    assert len(obs) == 1
    assert obs[0].string == 5
    assert obs[0].fret == 1


def test_other_fingers_cannot_stray_as_far():
    mapper = rect_mapper()
    landmarks = landmarks_for_obs(mapper, [Obs(finger=2, u=5.6, fret_cont=1.85)])
    assert extract_fingertips(landmarks, mapper) == []


@pytest.mark.parametrize(
    "u,fret_cont",
    [
        (2.5, 2.8),  # exatamente entre duas cordas
        (2.0, 0.2),  # antes da pestana: corda solta, não é pressão
        (2.0, 13.2),  # além da 12ª casa
        (-0.9, 2.8),  # fora do braço
        (6.1, 2.8),  # fora do braço
    ],
)
def test_rejects_positions_outside_the_neck(u, fret_cont):
    mapper = rect_mapper()
    landmarks = landmarks_for_obs(mapper, [Obs(finger=1, u=u, fret_cont=fret_cont)])
    assert extract_fingertips(landmarks, mapper) == []


def test_thumb_is_ignored_even_on_a_string():
    mapper = rect_mapper()
    points = [list(p) for p in landmarks_for_obs(mapper, [])]
    x, y = mapper.canonical_to_image(2.0, fret_to_t(2.8))
    points[4] = [x, y, 0.0]  # polegar
    obs = extract_fingertips([tuple(p) for p in points], mapper)
    assert obs == []


def test_returns_observations_sorted_by_finger():
    mapper = rect_mapper()
    landmarks = landmarks_for_obs(
        mapper,
        [Obs(finger=4, u=5.0, fret_cont=2.8), Obs(finger=1, u=2.0, fret_cont=1.85), Obs(finger=3, u=3.9, fret_cont=2.8)],
    )
    obs = extract_fingertips(landmarks, mapper)
    assert [o.finger for o in obs] == [1, 3, 4]
    assert all(o.finger in FINGERTIP_LANDMARKS for o in obs)
    payload = obs[0].to_dict()
    assert payload["name"] == "Indicador"
    assert payload["string_number"] == 4  # índice 2 = 4ª corda (Ré)
    assert 0.0 <= payload["confidence"] <= 1.0


def test_short_landmark_list_is_safe():
    mapper = rect_mapper()
    assert extract_fingertips([], mapper) == []
    assert extract_fingertips([(0.5, 0.5, 0.0)] * 10, mapper) == []
