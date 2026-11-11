from relaxed.ingest.winprob import classify_win_drop, winning_chances, win_probability_white, WINPROB_MODEL


def test_model_constant_and_bands():
    assert WINPROB_MODEL == "winprob-v1"
    assert winning_chances(0, None) == 0
    assert win_probability_white(0, None) == 0.5
    assert win_probability_white(None, 1) > 0.95
    assert win_probability_white(None, -1) < 0.05

    drop, band = classify_win_drop((200, None), (50, None))
    assert band == "inaccuracy"
    assert 0.05 < drop <= 0.15

    drop, band = classify_win_drop((400, None), (-80, None))
    assert band == "mistake"
    assert drop > 0.15

    drop, band = classify_win_drop((200, None), (180, None))
    assert band == "fine"
