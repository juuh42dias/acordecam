import pytest

from acordecam.music.library import (
    DEFAULT_LIBRARY,
    MAX_SHAPE_FRET,
    get_shape,
)
from acordecam.music.matcher import match_chords
from tests.helpers import Obs, synth_observations


def _obs(finger, u, fret):
    """Ponta de dedo logo atrás do traste (coordenada contínua)."""

    return Obs(finger=finger, u=u, fret_cont=fret - 0.2)


def test_library_is_consistent():
    ids = [shape.id for shape in DEFAULT_LIBRARY]
    assert len(ids) == len(set(ids))
    assert len(DEFAULT_LIBRARY) == 169
    for shape in DEFAULT_LIBRARY:
        assert len(shape.frets) == 6
        assert shape.groups, shape.id
        expected = {index: fret for index, fret in enumerate(shape.frets) if fret not in (0, None)}
        highest: dict[int, int] = {}
        touched: set[int] = set()
        for group in shape.groups:
            assert 0 <= group.first <= group.last <= 5, shape.id
            assert 1 <= group.fret <= MAX_SHAPE_FRET, shape.id
            assert group.finger in (None, 1), shape.id
            for string in range(group.first, group.last + 1):
                touched.add(string)
                assert string in expected, f"{shape.id}: grupo cobre corda solta/abafada {string}"
                assert group.fret <= expected[string], f"{shape.id}: grupo em casa maior que a da corda"
                highest[string] = max(highest.get(string, 0), group.fret)
        assert touched == set(expected), shape.id
        assert highest == expected, shape.id
        if shape.position == "barre":
            assert shape.barre is not None
            for string in range(shape.barre.first, shape.barre.last + 1):
                assert shape.frets[string] is not None
                assert shape.frets[string] >= shape.barre.fret
        else:
            assert shape.barre is None or shape.barre.first >= 2


def test_every_shape_matches_itself_in_synthetic_observations():
    failures = []
    for shape in DEFAULT_LIBRARY:
        observations = synth_observations(shape)
        assert 1 <= len(observations) <= 4, shape.id
        assert len({o.finger for o in observations}) == len(observations), shape.id
        matches = match_chords(observations)
        top = matches[0]
        if top.shape.name != shape.name:
            failures.append((shape.id, shape.name, top.shape.id, top.shape.name, top.cost))
        assert top.confidence >= 0.4, (shape.id, top.confidence)
    assert failures == []


@pytest.mark.parametrize(
    "shape_id,expected",
    [
        ("C_open", "C"),
        ("G_open", "G"),
        ("D_open", "D"),
        ("A_open", "A"),
        ("Am_open", "Am"),
        ("E_open", "E"),
        ("Em_open", "Em"),
        ("Dm_open", "Dm"),
        ("E7_open", "E7"),
        ("Am7_open", "Am7"),
        ("Cmaj7_open", "Cmaj7"),
        ("E1_maj", "F"),
        ("A2_min", "Bm"),
        ("A3_maj", "C"),
        ("E5_min", "Am"),
        ("E8_maj", "C"),
        ("A6_maj7", "Ebmaj7"),
        ("E10_maj", "D"),
    ],
)
def test_common_shapes_are_recognised(shape_id, expected):
    shape = get_shape(shape_id)
    matches = match_chords(synth_observations(shape))
    assert matches[0].shape.name == expected
    assert matches[0].confidence > 0.65
    assert matches[0].cost < 1.3


def test_grouped_fingers_alternative_fingering_for_a_shape():
    # C maior na pestana (x35553) também pode ser feito com três dedos em D/G/B.
    index = _obs(1, 5.2, 3)
    ring_barre = _obs(3, 4.05, 5)
    three_fingers = [_obs(2, 2.0, 5), _obs(3, 3.0, 5), _obs(4, 4.0, 5)]

    for extra in ([ring_barre], three_fingers):
        matches = match_chords([index, *extra])
        assert matches[0].shape.id == "A3_maj"
        assert matches[0].shape.name == "C"


def test_f_to_f_barre_and_bm_barre():
    f_shape = get_shape("E1_maj")  # 1 3 3 2 1 1
    observations = [_obs(1, 5.2, 1), _obs(3, 1.0, 3), _obs(4, 2.0, 3), _obs(2, 3.0, 2)]
    assert match_chords(observations)[0].shape.id == f_shape.id

    bm = get_shape("A2_min")  # x 2 4 4 3 2
    observations = [_obs(1, 5.2, 2), _obs(3, 2.0, 4), _obs(4, 3.0, 4), _obs(2, 4.0, 3)]
    matches = match_chords(observations)
    assert matches[0].shape.id == bm.id
    assert matches[0].shape.name == "Bm"
    assert matches[0].confidence > 0.8


def test_missing_finger_that_leaves_a_complete_smaller_shape_is_ambiguous():
    # Sem o indicador em B1, A3+D2 formam exatamente Cmaj7 (x32000).
    c_shape = get_shape("C_open")
    observations = [o for o in synth_observations(c_shape) if o.u < 3.5]
    assert len(observations) == 2
    matches = match_chords(observations)
    assert matches[0].shape.name == "Cmaj7"


def test_unplayed_strings_favour_the_complete_chord_over_power_chord_contacts():
    # G2 + B3 (sem tocar a 1ª corda) é a mesma mão de D5 e Dsus2; preferimos Dsus2.
    matches = match_chords([_obs(1, 3.0, 2), _obs(3, 4.0, 3)])
    assert matches[0].shape.name == "Dsus2"
    # D2 + G2 é a mesma mão de A5 e Asus2; preferimos Asus2.
    matches = match_chords([_obs(1, 2.0, 2), _obs(2, 3.0, 2)])
    assert matches[0].shape.name == "Asus2"


def test_extra_hovering_finger_is_tolerated_but_reduces_confidence():
    c = get_shape("C_open")
    clean = synth_observations(c)
    hover = [*clean, _obs(4, 4.8, 7)]
    clean_match = match_chords(clean)[0]
    noisy_match = match_chords(hover)[0]
    assert noisy_match.shape.name == "C"
    assert noisy_match.confidence < clean_match.confidence


def test_empty_observations_return_no_match():
    assert match_chords([]) == []


def test_match_result_is_deterministic():
    observations = synth_observations(get_shape("Am_open"))
    first = match_chords(observations, top_k=3)
    second = match_chords(observations, top_k=3)
    assert [(m.shape.id, m.cost, m.confidence) for m in first] == [
        (m.shape.id, m.cost, m.confidence) for m in second
    ]
    assert len(first) == 3
    assert all(a.confidence >= b.confidence for a, b in zip(first, first[1:]))
