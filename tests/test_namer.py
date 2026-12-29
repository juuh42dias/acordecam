import pytest

from acordecam.music.namer import (
    TUNINGS,
    full_name_pt,
    get_tuning,
    parse_chord_name,
    transpose_name,
)


@pytest.mark.parametrize(
    "name,semitones,expected",
    [
        ("C", -1, "B"),
        ("C", -2, "Bb"),
        ("D", -1, "Db"),
        ("E", -1, "Eb"),
        ("F", -1, "E"),
        ("F#", -1, "F"),
        ("G", -1, "Gb"),
        ("A", -1, "Ab"),
        ("B", -1, "Bb"),
        ("Bb", -1, "A"),
        ("G", -2, "F"),
        ("F#", -2, "E"),
        ("Am", -1, "Abm"),
        ("Cmaj7", -2, "Bbmaj7"),
        ("Dsus4", -1, "Dbsus4"),
        ("F", 2, "G"),
        ("C", 0, "C"),
    ],
)
def test_transpose_name_preserves_quality(name, semitones, expected):
    assert transpose_name(name, semitones) == expected


@pytest.mark.parametrize(
    "name,expected",
    [
        ("C", "Dó maior"),
        ("Am", "Lá menor"),
        ("F#m7", "Fá♯ menor com sétima"),
        ("Bb", "Si♭ maior"),
        ("Cmaj7", "Dó maior com sétima maior"),
        ("Gsus4", "Sol suspenso (4ª)"),
        ("Dsus2", "Ré suspenso (2ª)"),
        ("B7", "Si com sétima"),
        ("Cadd9", "Dó maior com nona adicionada"),
        ("A6", "Lá maior com sexta"),
        ("Eb", "Mi♭ maior"),
    ],
)
def test_full_name_in_portuguese(name, expected):
    assert full_name_pt(name) == expected


def test_invalid_names_are_rejected():
    for bad in ["", "H", "C##", "Xm"]:
        with pytest.raises(ValueError):
            parse_chord_name(bad)
    with pytest.raises(ValueError):
        full_name_pt("H7")
    with pytest.raises(ValueError):
        transpose_name("H", -1)


def test_tuning_presets_and_labels():
    assert list(TUNINGS) == ["standard", "half_down", "whole_down"]
    assert TUNINGS["standard"].semitone_offset == 0
    assert TUNINGS["half_down"].semitone_offset == -1
    assert TUNINGS["whole_down"].semitone_offset == -2
    assert TUNINGS["standard"].ascii_labels_high_to_low == ("e", "B", "G", "D", "A", "E")
    assert TUNINGS["half_down"].ascii_labels_high_to_low[0] == "Eb"
    assert "E♭" in TUNINGS["half_down"].label
    with pytest.raises(ValueError):
        get_tuning("drop_z")
    payload = TUNINGS["standard"].to_dict()
    assert payload["id"] == "standard" and isinstance(payload["strings"], list)
