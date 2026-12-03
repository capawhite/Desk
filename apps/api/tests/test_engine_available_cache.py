"""engine_available / analyze_fen use the eval engine; import uses a separate process."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import chess
import chess.engine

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


def test_eval_and_import_use_separate_engines(monkeypatch):
    stockfish.clear_engine_available_cache()
    monkeypatch.setattr(stockfish, "ENGINE_EVAL_HASH_MB", 16)
    monkeypatch.setattr(stockfish, "ENGINE_IMPORT_HASH_MB", 64)
    monkeypatch.setattr(stockfish, "ENGINE_THREADS", 1)

    eval_eng = MagicMock()
    import_eng = MagicMock()

    fake_score = MagicMock()
    fake_score.pov.return_value.is_mate.return_value = False
    fake_score.pov.return_value.score.return_value = 0
    fake_score.relative = chess.engine.Cp(0)
    eval_eng.analyse.return_value = {"score": fake_score, "pv": []}
    import_eng.analyse.return_value = {"score": fake_score}

    engines = [eval_eng, import_eng]

    def popen(_path):
        return engines.pop(0)

    fen = "8/8/8/8/8/8/8/4K2k w - - 0 1"
    board = chess.Board(fen)
    with patch.object(stockfish.chess.engine.SimpleEngine, "popen_uci", side_effect=popen) as mocked:
        stockfish.analyze_fen(fen)
        stockfish.analyse_depth_relative(board, 8)
        assert mocked.call_count == 2
        assert eval_eng.analyse.call_count == 1
        assert import_eng.analyse.call_count == 1
        assert eval_eng is not import_eng
        eval_eng.configure.assert_called_with({"Threads": 1, "Hash": 16})
        import_eng.configure.assert_called_with({"Threads": 1, "Hash": 64})
    stockfish.clear_engine_available_cache()


def test_spawn_uses_distinct_hash_budgets(monkeypatch):
    stockfish.clear_engine_available_cache()
    monkeypatch.setattr(stockfish, "ENGINE_EVAL_HASH_MB", 16)
    monkeypatch.setattr(stockfish, "ENGINE_IMPORT_HASH_MB", 64)
    monkeypatch.setattr(stockfish, "ENGINE_THREADS", 1)

    hashes: list[int] = []

    def popen(_path):
        eng = MagicMock()

        def configure(opts):
            hashes.append(int(opts["Hash"]))

        eng.configure.side_effect = configure
        return eng

    with patch.object(stockfish.chess.engine.SimpleEngine, "popen_uci", side_effect=popen):
        assert stockfish.engine_available() is True
        with stockfish._import_lock:
            stockfish._get_import_engine()
    assert hashes == [16, 64]
    stockfish.clear_engine_available_cache()
