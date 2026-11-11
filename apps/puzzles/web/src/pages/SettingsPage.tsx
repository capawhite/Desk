import { Link } from "react-router-dom";
import { useSettings } from "../lib/settings/context";
import { BOARD_THEMES, PIECE_THEMES } from "../lib/settings/themes";
import {
  DEFAULT_SETTINGS,
  MAX_OPPONENT_DEPTH,
  MIN_OPPONENT_DEPTH,
  type BoardThemeId,
  type PieceThemeId,
  type ReplyDelayPref,
} from "../lib/settings/types";
import type { PlayMode } from "../lib/puzzle/types";

export function SettingsPage() {
  const { settings, update, reset } = useSettings();

  return (
    <div className="page-card settings-page">
      <h1>Settings</h1>
      <p className="settings-lead">
        These stay in this browser. The other side’s replies never mention a computer — depth only
        changes how far they look ahead.
      </p>

      <fieldset>
        <legend>Play</legend>
        <div className="mode-toggle" role="group" aria-label="Puzzle mode">
          {(["discovery", "strict"] as PlayMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={settings.mode === mode ? "on" : ""}
              onClick={() => update({ mode })}
            >
              {mode === "strict" ? "Strict" : "Discovery"}
            </button>
          ))}
        </div>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={settings.hintsEnabled}
            onChange={(event) => update({ hintsEnabled: event.target.checked })}
          />
          Highlight the piece to move
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={settings.autoQueen}
            onChange={(event) => update({ autoQueen: event.target.checked })}
          />
          Auto-queen promotions
        </label>
      </fieldset>

      <fieldset>
        <legend>Feedback</legend>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={settings.showEval}
            onChange={(event) => update({ showEval: event.target.checked })}
          />
          Show evaluation
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={settings.sounds}
            onChange={(event) => update({ sounds: event.target.checked })}
          />
          Sounds for moves and results
        </label>
      </fieldset>

      <fieldset>
        <legend>Board</legend>
        <p className="field-label">Squares</p>
        <div className="swatches" role="group" aria-label="Board theme">
          {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`swatch${settings.boardTheme === id ? " on" : ""}`}
              onClick={() => update({ boardTheme: id })}
              aria-pressed={settings.boardTheme === id}
            >
              <span
                className="swatch-pair"
                style={{
                  background: `linear-gradient(90deg, ${BOARD_THEMES[id].colors.light} 50%, ${BOARD_THEMES[id].colors.dark} 50%)`,
                }}
              />
              {BOARD_THEMES[id].label}
            </button>
          ))}
        </div>
        <p className="field-label">Pieces</p>
        <div className="choice-row" role="radiogroup" aria-label="Piece theme">
          {(Object.keys(PIECE_THEMES) as PieceThemeId[]).map((id) => (
            <label key={id}>
              <input
                type="radio"
                name="pieces"
                checked={settings.pieceTheme === id}
                onChange={() => update({ pieceTheme: id })}
              />
              {PIECE_THEMES[id].label}
            </label>
          ))}
        </div>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={settings.legalHighlights}
            onChange={(event) => update({ legalHighlights: event.target.checked })}
          />
          Highlight legal moves
        </label>
      </fieldset>

      <fieldset>
        <legend>The other side</legend>
        <label className="range-row">
          <span>
            How far ahead they look <strong>{settings.opponentDepth}</strong>
          </span>
          <input
            type="range"
            min={MIN_OPPONENT_DEPTH}
            max={MAX_OPPONENT_DEPTH}
            value={settings.opponentDepth}
            onChange={(event) => update({ opponentDepth: Number(event.target.value) })}
          />
        </label>
        <p className="field-label">Pause before they move</p>
        <div className="choice-row" role="radiogroup" aria-label="Reply delay">
          {(["short", "natural", "slow"] as ReplyDelayPref[]).map((pref) => (
            <label key={pref}>
              <input
                type="radio"
                name="delay"
                checked={settings.replyDelay === pref}
                onChange={() => update({ replyDelay: pref })}
              />
              {pref === "short" ? "Short" : pref === "natural" ? "Natural" : "Unhurried"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="settings-actions">
        <button type="button" onClick={reset} disabled={sameSettings()}>
          Reset to defaults
        </button>
        <Link to="/">Back to puzzles</Link>
      </div>
    </div>
  );

  function sameSettings() {
    return JSON.stringify(settings) === JSON.stringify(DEFAULT_SETTINGS);
  }
}
