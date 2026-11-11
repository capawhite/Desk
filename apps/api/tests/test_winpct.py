from app.pipeline.winpct import cp_to_winpct, score_to_winpct, severity_from_loss


def test_equal_position_near_fifty():
    assert abs(cp_to_winpct(0) - 50.0) < 0.01


def test_winning_cp_above_fifty():
    assert cp_to_winpct(200) > 60
    assert cp_to_winpct(500) > 80


def test_losing_cp_below_fifty():
    assert cp_to_winpct(-200) < 40
    assert cp_to_winpct(-500) < 20


def test_mate_scores():
    assert score_to_winpct(None, 1) >= 99
    assert score_to_winpct(None, -1) <= 1


def test_severity_thresholds():
    assert severity_from_loss(0) == "excellent"
    assert severity_from_loss(2) == "excellent"
    assert severity_from_loss(2.1) == "good"
    assert severity_from_loss(5) == "good"
    assert severity_from_loss(5.1) is None
    assert severity_from_loss(9) is None
    assert severity_from_loss(10) == "inaccuracy"
    assert severity_from_loss(20) == "mistake"
    assert severity_from_loss(30) == "blunder"
