from acordecam.music.stabilizer import ChordStabilizer


def feed(stabilizer, shape_id, confidence, start, end, step=100):
    snapshots = []
    t = start
    while t <= end + 1e-9:
        snapshots.append((t, stabilizer.update(shape_id, confidence, float(t))))
        t += step
    return snapshots


def test_new_chord_requires_hold_time():
    stab = ChordStabilizer()
    snapshots = feed(stab, "C_open", 0.9, 0, 900)
    by_time = {t: stable for t, stable in snapshots}
    assert by_time[400] is None
    stable = by_time[500]
    assert stable is not None
    assert stable.shape_id == "C_open"
    assert stable.epoch == 1
    assert stable.since_ms == 500.0
    assert stable.held_ms(900.0) == 400.0
    # Enquanto segura, o epoch não muda e o tempo continua crescendo.
    assert by_time[900].epoch == 1
    assert by_time[900].held_ms(900.0) == 400.0
    assert 0.85 <= by_time[900].confidence <= 0.95


def test_switching_chord_requires_switch_time_and_bumps_epoch():
    stab = ChordStabilizer()
    feed(stab, "C_open", 0.9, 0, 1200)
    # A mão muda para G em 1300.
    snapshots = feed(stab, "G_open", 0.9, 1300, 2400)
    by_time = {t: stable for t, stable in snapshots}
    assert by_time[1900].shape_id == "C_open"
    assert by_time[2000].shape_id == "C_open"
    switched = by_time[2100]
    assert switched.shape_id == "G_open"
    assert switched.epoch == 2
    assert switched.since_ms == 2100.0
    # Continua em G depois.
    assert by_time[2400].shape_id == "G_open"
    assert by_time[2400].epoch == 2


def test_release_then_same_chord_gets_new_epoch():
    stab = ChordStabilizer()
    feed(stab, "C_open", 0.9, 0, 1000)
    snapshots = feed(stab, None, 0.0, 1100, 2200)
    by_time = {t: stable for t, stable in snapshots}
    # Último quadro válido foi em 1000; 950 ms depois o acorde é solto.
    assert by_time[1900] is not None
    assert by_time[2000] is None
    assert by_time[2200] is None

    reacquired = feed(stab, "C_open", 0.85, 2500, 3500)
    by_time = {t: stable for t, stable in reacquired}
    assert by_time[2900] is None
    assert by_time[3000] is not None
    assert by_time[3000].shape_id == "C_open"
    assert by_time[3000].epoch == 2


def test_single_frame_flicker_does_not_switch():
    stab = ChordStabilizer()
    feed(stab, "C_open", 0.9, 0, 1000)
    sequence = [
        (1100, "C_open"),
        (1200, "G_open"),
        (1300, "C_open"),
        (1400, "C_open"),
        (1500, "C_open"),
        (1600, "C_open"),
        (1700, "C_open"),
    ]
    for t, chord in sequence:
        stable = stab.update(chord, 0.9, float(t))
        assert stable is not None
        assert stable.shape_id == "C_open"
        assert stable.epoch == 1


def test_low_confidence_frames_are_ignored():
    stab = ChordStabilizer()
    for t in range(0, 2001, 100):
        assert stab.update("C_open", 0.2, float(t)) is None
    feed(stab, "Am_open", 0.8, 2100, 2700)
    stable = stab.update("Am_open", 0.8, 2600.0)
    assert stable is not None and stable.shape_id == "Am_open" and stable.epoch == 1


def test_reset_clears_state_and_epochs():
    stab = ChordStabilizer()
    feed(stab, "C_open", 0.9, 0, 800)
    assert stab.current is not None
    stab.reset()
    assert stab.current is None
    snapshots = feed(stab, "D_open", 0.9, 0, 600)
    assert snapshots[-1][1] is not None
    assert snapshots[-1][1].epoch == 1
    assert snapshots[-1][1].shape_id == "D_open"


def test_irregular_frame_spacing_still_stabilizes():
    stab = ChordStabilizer()
    for t in (0, 180, 390, 610, 800):
        stable = stab.update("E_open", 0.85, float(t))
    assert stable is not None
    assert stable.shape_id == "E_open"
    assert stable.epoch == 1
    assert stable.since_ms <= 610.0
