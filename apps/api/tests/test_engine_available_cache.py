"""engine_available reuses a shared Stockfish process."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

from app.engine import stockfish


def test_engine_available_reuses_shared_engine(monkeypatch):
    stockfish.clear_engine_available_cache()
    monkeypatch.setattr(stockfish, "ENGINE_AVAILABLE_TTL_S", 60.0)

    fake_eng = MagicMock()
    with patch.object(stockfish.chess.engine.SimpleEngine, "popen_uci", return_value=fake_eng) as popen:
        assert stockfish.engine_available() is True
        assert stockfish.engine_available() is True
        assert popen.call_count == 1
    fake_eng.quit.assert_not_called()
    stockfish.clear_engine_available_cache()
    fake_eng.quit.assert_called()


def test_analyze_fen_reuses_shared_engine(monkeypatch):
    stockfish.clear_engine_available_cache()

    fake_eng = MagicMock()
    fake_score = MagicMock()
    fake_score.pov.return_value.is_mate.return_value = False
    fake_score.pov.return_value.score.return_value = 12
    fake_eng.analyse.return_value = {
        "score": fake_score,
        "pv": [],
    }

    fen = "8/8/8/8/8/8/8/4K2k w - - 0 1"
    with patch.object(stockfish.chess.engine.SimpleEngine, "popen_uci", return_value=fake_eng) as popen:
        first = stockfish.analyze_fen(fen)
        second = stockfish.analyze_fen(fen)
        assert popen.call_count == 1
        assert fake_eng.analyse.call_count == 2
        assert first.from_cache is False
        assert second.from_cache is False
    stockfish.clear_engine_available_cache()
