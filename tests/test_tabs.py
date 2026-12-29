import pytest

from acordecam.music.tabs import TabEvent, render_ascii

C = {"name": "C", "frets": [None, 3, 2, 0, 1, 0]}
G = {"name": "G", "frets": [3, 2, 0, 0, 0, 3]}
AM = {"name": "Am", "frets": [None, 0, 2, 2, 1, 0]}
F = {"name": "F", "frets": [1, 3, 3, 2, 1, 1]}


def test_render_ascii_c_g_am_f_exact():
    text = render_ascii([C, G, AM, F])
    assert text == (
        "Tablatura — AcordeCam\n"
        "Afinação: Padrão (E A D G B E)\n"
        "Ordem dos acordes reconhecidos pela câmera; sem marcação de ritmo.\n"
        "\n"
        "     C     G     Am    F   \n".rstrip()
        + "\n"
        "e |--0---|--3---|--0---|--1---|\n"
        "B |--1---|--0---|--1---|--1---|\n"
        "G |--0---|--0---|--2---|--2---|\n"
        "D |--2---|--0---|--2---|--3---|\n"
        "A |--3---|--2---|--0---|--3---|\n"
        "E |--x---|--3---|--x---|--1---|\n"
    )


def test_no_header_and_empty():
    body = render_ascii([C], show_header=False)
    assert body.splitlines()[0].strip() == "C"
    assert len(body.splitlines()) == 7
    assert render_ascii([]) == "Tablatura vazia — toque alguns acordes para começar."


def test_multiple_systems_and_two_digit_frets():
    events = [C, G, AM, F, {"name": "B7", "frets": [None, 2, 1, 2, 0, 2]}, {"name": "C#m", "frets": [None, 4, None, 6, 5, 4]}]
    text = render_ascii(events, per_system=4, show_header=False)
    blocks = text.split("\n\n")
    assert len(blocks) == 2
    first_lines = blocks[0].splitlines()
    second_lines = blocks[1].splitlines()
    assert len(first_lines) == 7 and len(second_lines) == 7
    assert [line.split()[0] for line in first_lines[1:]] == ["e", "B", "G", "D", "A", "E"]
    assert "B7" in second_lines[0] and "C#m" in second_lines[0]
    assert "--4---" in "\n".join(second_lines)
    assert "--6---" in "\n".join(second_lines)
    # Colunas têm sempre 6 caracteres entre barras.
    for line in second_lines[1:]:
        cells = line.split("|")[1:]
        assert len(cells) == 3
        assert all(len(cell) == 6 for cell in cells[:2])


def test_two_digit_fret_cell_width():
    text = render_ascii([{"name": "Dm", "frets": [None, None, 12, 12, 10, 12]}], show_header=False)
    rows = text.splitlines()[1:]
    for row in rows:
        content = row.split("|", 1)[1].rstrip("|")
        assert len(content) == 6
    assert "-12---" in text
    assert "-10---" in text


def test_half_step_down_uses_flat_labels():
    text = render_ascii([C], tuning_id="half_down", show_header=False)
    lines = text.splitlines()
    assert [line.split()[0] for line in lines[1:]] == ["Eb", "Bb", "Gb", "Db", "Ab", "Eb"]
    assert lines[1].startswith("Eb |--0---|")


def test_tab_event_validation():
    event = TabEvent.from_mapping({"name": "C", "frets": [None, 3, "2", 0, "x", 0]})
    assert event.frets == (None, 3, 2, 0, None, 0)
    for bad in [
        {"name": "", "frets": [0] * 6},
        {"name": "C", "frets": [0] * 5},
        {"name": "C", "frets": [0] * 6 + [0]},
        {"name": "C", "frets": [0, 0, 0, 0, 0, 25]},
        {"name": "C", "frets": [0, 0, 0, 0, 0, 1.5]},
        {"name": "C", "frets": [0, 0, 0, 0, 0, "abc"]},
    ]:
        with pytest.raises(ValueError):
            TabEvent.from_mapping(bad)
    with pytest.raises(ValueError):
        render_ascii([C], per_system=0)
    with pytest.raises(ValueError):
        render_ascii([C], tuning_id="unknown")
