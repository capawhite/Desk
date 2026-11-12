import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { getStats } from "../lib/api";
import { PRACTICE_DECKS, TRAINABLE_TAGS, practiceDeckTitle } from "../lib/practiceDecks";

export type TagPickerProps = {
  value: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
  label?: string;
};

function canonicalPool(extra: string[]): string[] {
  const set = new Set<string>();
  for (const d of PRACTICE_DECKS) set.add(d.tag);
  for (const t of TRAINABLE_TAGS) set.add(t);
  for (const t of extra) {
    const trimmed = t.trim();
    if (trimmed) set.add(trimmed);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

function tagLabel(tag: string): string {
  if (tag.startsWith("lesson:")) return tag;
  return practiceDeckTitle(tag);
}

function normalizeQuery(q: string): string {
  return q.trim();
}

/** Exact match ignoring case; prefer canonical casing from pool. */
function findExact(pool: string[], query: string): string | null {
  const q = query.toLowerCase();
  return pool.find((t) => t.toLowerCase() === q) ?? null;
}

export function TagPicker({
  value,
  onChange,
  disabled = false,
  label = "Tags",
}: TagPickerProps) {
  const [query, setQuery] = useState("");
  const [existing, setExisting] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    getStats()
      .then((stats) => {
        if (!live) return;
        setExisting((stats.by_tag ?? []).map((row) => row.tag).filter(Boolean));
      })
      .catch(() => {
        if (live) setExisting([]);
      });
    return () => {
      live = false;
    };
  }, []);

  const pool = useMemo(() => canonicalPool([...existing, ...value]), [existing, value]);

  const selected = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of value) {
      const key = t.trim();
      if (!key || seen.has(key.toLowerCase())) continue;
      seen.add(key.toLowerCase());
      out.push(key);
    }
    return out;
  }, [value]);

  const filtered = useMemo(() => {
    const q = normalizeQuery(query).toLowerCase();
    const unselected = pool.filter(
      (t) => !selected.some((s) => s.toLowerCase() === t.toLowerCase()),
    );
    if (!q) return unselected;
    return unselected.filter(
      (t) => t.toLowerCase().includes(q) || tagLabel(t).toLowerCase().includes(q),
    );
  }, [pool, query, selected]);

  const exact = normalizeQuery(query) ? findExact(pool, normalizeQuery(query)) : null;
  const canAddCustom =
    Boolean(normalizeQuery(query)) &&
    !exact &&
    !selected.some((s) => s.toLowerCase() === normalizeQuery(query).toLowerCase());

  function addTag(tag: string) {
    const trimmed = tag.trim();
    if (!trimmed) return;
    if (selected.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setQuery("");
      setOpen(false);
      return;
    }
    const canonical = findExact(pool, trimmed) ?? trimmed;
    onChange([...selected, canonical]);
    setQuery("");
    setOpen(false);
  }

  function removeTag(tag: string) {
    onChange(selected.filter((t) => t !== tag));
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (exact) addTag(exact);
      else if (filtered[0]) addTag(filtered[0]);
      else if (canAddCustom) addTag(normalizeQuery(query));
    } else if (e.key === "Backspace" && !query && selected.length) {
      removeTag(selected[selected.length - 1]!);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="tag-picker">
      <span className="tag-picker-label">{label}</span>
      <p className="hint tag-picker-hint">
        Type to search themes (fork, pin, opening…). Click a match to add it. Selected tags appear
        above — click one to remove. If nothing matches, choose <strong>Add “…”</strong> to create a
        new tag.
      </p>
      <div className="tag-picker-selected" role="list">
        {selected.length === 0 && <span className="muted">No tags yet</span>}
        {selected.map((tag) => (
          <button
            key={tag}
            type="button"
            className="tag-chip is-selected"
            role="listitem"
            disabled={disabled}
            onClick={() => removeTag(tag)}
            title={`Remove ${tag}`}
          >
            {tagLabel(tag)}
            <span aria-hidden="true"> ×</span>
          </button>
        ))}
      </div>

      <div className="tag-picker-input-wrap">
        <input
          className="tag-picker-input"
          type="text"
          value={query}
          disabled={disabled}
          placeholder="Search tags — e.g. fork, mate in 2…"
          aria-label="Search tags"
          aria-autocomplete="list"
          aria-expanded={open}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={onKeyDown}
        />
        {open && (filtered.length > 0 || canAddCustom) && (
          <ul className="tag-picker-suggest" role="listbox">
            {filtered.map((tag) => (
              <li key={tag}>
                <button
                  type="button"
                  className="tag-picker-suggest-item"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addTag(tag)}
                >
                  {tagLabel(tag)}
                  <span className="muted"> {tag}</span>
                </button>
              </li>
            ))}
            {canAddCustom && (
              <li>
                <button
                  type="button"
                  className="tag-picker-suggest-item is-custom"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addTag(normalizeQuery(query))}
                >
                  Add “{normalizeQuery(query)}”
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
