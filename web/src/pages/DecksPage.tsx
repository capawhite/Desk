import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { exportDeck, importDeck, listDecks, type Deck, type DeckExport } from "../lib/api";

export function DecksPage() {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [importName, setImportName] = useState("");

  async function reload() {
    setLoading(true);
    setError(null);
    try {
      const res = await listDecks();
      setDecks(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function onExport(id: string, name: string) {
    setError(null);
    setMessage(null);
    try {
      const data = await exportDeck(id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name.replace(/\s+/g, "_").toLowerCase() || "deck"}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage(`Exported ${data.cards.length} card(s) from “${name}”.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function onImportFile(file: File) {
    setError(null);
    setMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DeckExport;
      const res = await importDeck({
        format: parsed.format,
        deck: parsed.deck,
        cards: parsed.cards,
        deck_name: importName.trim() || undefined,
      });
      setMessage(`Imported ${res.imported} card(s) into “${res.deck_name}” (skipped ${res.skipped}).`);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards">
            ← Cards home
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Decks</h1>
          <p className="lede">
            The Demo deck is always here. Games you add land in Inbox for this browser session. Export a
            pile to keep a copy, or import a file to bring those cards back until you close the browser.
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {message && <p className="hint grade-note">{message}</p>}
      {loading && <p className="hint">Loading…</p>}

      <section className="shell-panel" style={{ marginBottom: "1.25rem" }}>
        <h2>Import JSON</h2>
        <label className="field">
          Optional deck name override
          <input
            value={importName}
            onChange={(e) => setImportName(e.target.value)}
            placeholder="Leave blank to use name from file"
          />
        </label>
        <label className="field">
          Deck file
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImportFile(f);
              e.target.value = "";
            }}
          />
        </label>
      </section>

      <ul className="card-list">
        {decks.map((d) => (
          <li key={d.id} className="card-row">
            <div className="card-row-main">
              <div className="card-row-head">
                <strong>{d.name}</strong>
                <span className="meta">
                  {d.card_count} card{d.card_count === 1 ? "" : "s"}
                </span>
              </div>
            </div>
            <div className="actions">
              <button type="button" onClick={() => void onExport(d.id, d.name)}>
                Export
              </button>
              <Link className="button-link ghost-link" to={`/cards/browse?deck=${d.id}`}>
                Browse
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {!loading && decks.length === 0 && <p className="hint">No decks yet — upload a PGN or create a card.</p>}
    </div>
  );
}
