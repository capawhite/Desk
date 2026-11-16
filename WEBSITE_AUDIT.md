# Desk / EDAMI — Independent Website & Codebase Audit

**Product:** Miguel Illescas Chess Academy (EDAMI) / Desk  
**Scope:** Full monorepo (`apps/web`, `apps/api`, `apps/puzzles`), product UX, chess logic, security, performance, SEO, testing  
**Date:** 2026-11-15  
**Method:** Read-only source inspection across architecture, API, web, puzzles, tests, and deploy config; prior local runtime observation (Vite `:5174`, API `:8100`). No production exploitation. No application code was modified for this audit.

**Verification labels used below:**
- **Code** — confirmed in source
- **Runtime** — observed with local servers / browser
- **Both** — code + runtime
- **Assumed** — reasoned risk not freshly measured (e.g. Core Web Vitals on production)

---

## 1. EXECUTIVE SUMMARY

EDAMI is not a thin Chess.com clone. It is a **study operating system**: import your games, extract teachable moments with Stockfish, schedule them with FSRS, then Review / Test Yourself / open Tactics. That thesis is coherent and differentiating. The Learn → Gym → Cards information architecture, cook-vs-detect card quality pipeline, import deduplication, and bilingual (EN/ES) core chrome are real strengths.

It is **not yet launch-ready as a consumer growth product**. The shortest path to “solve a puzzle” is buried; SEO/shareability is blocked by `HashRouter` and a bare HTML shell; identity is a single browser cookie with no accounts; server Stockfish forks a process per FEN; TTS can burn OpenAI budget without a session quota; and there is no CI/e2e safety net.

**Biggest strengths:** clear product loop, thoughtful chess-card pipeline, solid session-scoped ownership for cards/jobs.  
**Biggest weaknesses:** first-puzzle friction, ops/CPU cost model, identity/progress portability, discoverability/SEO.  
**Biggest opportunity:** make “start training in 30 seconds” the default path while keeping the import→flashcard depth as the power feature—not the only door.

---

## 2. SCORECARD

| Dimension | Score | Confidence | Verified via | Brief reasoning |
|-----------|------:|------------|--------------|-----------------|
| A. Product strategy & UX | **6.5** | Medium-High | Code + partial runtime | Strong IA and returning-user strip; weak cold-start / first puzzle |
| B. Visual design & UI/UX | **7.0** | Medium | Code + runtime | Distinct brand, improved browse boards; some clutter and dual surfaces |
| C. Chess puzzle experience | **7.0** | Medium-High | Code | Cook/detect quality is serious; queen-only promo, orientation quirks, dual trainers |
| D. Code quality & architecture | **6.5** | High | Code | Clean monorepo split; session memory + Stockfish lifecycle debt |
| E. Performance | **5.0** | Medium | Code (Assumed CWV) | Process-per-FEN, thumb queue, dual Stockfish WASM; CWV not measured on prod |
| F. Security & privacy | **5.5** | High | Code | Good job/card authz; Secure cookie missing; TTS unmetered; no accounts |
| G. Scalability & reliability | **4.5** | High | Code | Single analyze worker, unbounded session cache, long imports |
| H. Accessibility | **5.0** | Medium | Code | Some ARIA; nested buttons; limited keyboard chess |
| I. SEO & growth | **3.0** | High | Code | HashRouter + no meta/OG/sitemap/robots |
| J. Testing & QA | **5.5** | High | Code | Strong API unit tests; thin web chess/UI; no e2e/CI |
| K. Differentiation & potential | **7.5** | Medium | Code + product analysis | Unique import→FSRS loop; must not hide it behind empty Gym |

Scores reflect **pre-launch audit**, not a finished product grade.

---

## 3. WHAT THE WEBSITE DOES WELL

1. **Clear product modes** — Learn / Gym / Cards in [`SiteNav.tsx`](apps/web/src/components/SiteNav.tsx) with contextual Gym tools (Review, Test Yourself, Decks, Tactics trainer).
2. **Home journey** — Brand-forward landing, sample lesson, import, three ways in, Gym bridge ([`home/LandingPage.tsx`](apps/web/src/home/LandingPage.tsx), [`Hero.tsx`](apps/web/src/home/Hero.tsx)).
3. **Returning users** — Due-count strip → Gym ([`ReturningStrip.tsx`](apps/web/src/home/ReturningStrip.tsx)).
4. **Gym focus shortlist** — Stats-driven tags → deep links with limits ([`GymPage.tsx`](apps/web/src/pages/GymPage.tsx), [`todayPattern.ts`](apps/web/src/lib/todayPattern.ts)).
5. **Card quality pipeline** — Detect (own errors) vs cook (forced tactics); brilliant reserved for piece sacs ([`detect.py`](apps/api/app/pipeline/detect.py), [`puzzle_cook.py`](apps/api/app/pipeline/puzzle_cook.py)).
6. **Import dedup** — Per-game Link/Site identity; bare `Chess.com` Site no longer blocks re-import ([`game_identity.py`](apps/api/app/game_identity.py)).
7. **FSRS scheduling** — Review grades drive real spaced repetition ([`apps/api/app/scheduler/`](apps/api/app/scheduler/)).
8. **Session ownership** — Jobs/cards keyed to `s:{session_id}`; ownership tests exist ([`test_job_ownership.py`](apps/api/tests/test_job_ownership.py)).
9. **EN/ES i18n core** — Typed catalogs for nav/home/gym/review/test/upload/cards ([`apps/web/src/i18n/`](apps/web/src/i18n/)).
10. **Display tag hygiene** — Pipeline tags hidden in UI ([`cardTags.ts`](apps/web/src/lib/cardTags.ts)).
11. **Docker single-service deploy** — Web + puzzles + API + Stockfish in one image ([`Dockerfile`](Dockerfile)).

**Preserve these.** Do not flatten EDAMI into “just another puzzle ladder” without the import/study depth.

---

## 4. CRITICAL ISSUES

### C1 — Unmetered TTS can burn paid API budget
- **Evidence (Code):** [`apps/api/app/api/tts.py`](apps/api/app/api/tts.py) L18–33 — `POST /v1/tts` with char cap only; no session/IP rate limit.
- **Impact:** Cost abuse if `OPENAI_API_KEY` is set in production.
- **Fix:** Bind to session, rate-limit per day, fail closed when key missing (already 503 on config error).

### C2 — Stockfish process spawned per analysis (and on health)
- **Evidence (Code):** [`stockfish.py`](apps/api/app/engine/stockfish.py) L37–43 (`engine_available`), L71–80 (`popen_uci` / `quit` per FEN); health calls engine ([`main.py`](apps/api/app/main.py) L140).
- **Impact:** Import latency, host CPU thrash, DoS via `/v1/evaluate` and health probes.
- **Fix:** Persistent engine pool; cache `engine_available`; throttle evaluate.

### C3 — Unbounded in-memory session catalog
- **Evidence (Code):** [`catalog.py`](apps/api/app/catalog.py) `_sessions` dict; hydrate-all-cards per cookie; no TTL/eviction.
- **Impact:** Memory growth with unique cookies; multi-tenant instability.
- **Fix:** LRU/TTL eviction; prefer DB queries for list paths.

### C4 — Cookie session without `Secure` flag
- **Evidence (Code):** [`main.py`](apps/api/app/main.py) L73–79 — `httponly` + `samesite=lax`, no `secure=True`.
- **Impact:** Session theft if ever served over HTTP; cookie is full account.
- **Fix:** Set `secure` in production; consider `__Host-` prefix and rotation.

### C5 — Cold start does not lead to a puzzle
- **Evidence (Code + Runtime):** Empty Gym CTAs are Import / Courses only ([`GymPage.tsx`](apps/web/src/pages/GymPage.tsx) L42–48); Home primary CTA is sample lesson, not trainer.
- **Impact:** Beginners bounce; “puzzle platform” expectation unmet.
- **Fix:** Home + empty Gym primary CTA → Tactics trainer (seed Morphy) in ≤2 clicks.

---

## 5. DETAILED FINDINGS

### PROD-01 — First puzzle buried
- **Category:** Product / UX  
- **Severity:** High  
- **Evidence:** Code — Gym empty state; Home hero; Tactics only in Gym secondary nav ([`SiteNav.tsx`](apps/web/src/components/SiteNav.tsx)). Runtime — local navigation confirms.  
- **Problem:** Users must discover Gym → Tactics or earn a puzzle-worthy card.  
- **Impact:** Activation failure for casual solvers.  
- **Solution:** “Solve a sample tactic” on Home; empty Gym includes Tactics CTA; keep import as secondary.  
- **Effort:** Small · **Priority:** P0

### PROD-02 — Dual tactics surfaces (Desk cards vs Relaxed iframe)
- **Category:** Product / Architecture  
- **Severity:** Medium  
- **Evidence:** Code — [`PuzzlesPage.tsx`](apps/web/src/pages/PuzzlesPage.tsx) iframe; [`cardToPuzzle.ts`](apps/web/src/lib/puzzle/cardToPuzzle.ts) handoff; separate `apps/puzzles` SPA.  
- **Problem:** Two Stockfish instances, two UIs, worthiness gate sends some cards to Analyze instead.  
- **Impact:** Cognitive load; performance; inconsistent teaching UX.  
- **Solution:** Short term: unify entry copy. Medium: one solver shell with shared board chrome.  
- **Effort:** Medium–Large · **Priority:** P1

### PROD-03 — No durable accounts / cross-device progress
- **Category:** Product / Reliability  
- **Severity:** High (for retention)  
- **Evidence:** Code — cookie-only identity ([`catalog.py`](apps/api/app/catalog.py)).  
- **Problem:** Clearing cookies / new device = lost library.  
- **Impact:** Retention cliff; support burden.  
- **Solution:** Optional email/magic-link or export/import decks (partially exists) promoted in UI.  
- **Effort:** Large · **Priority:** P1

### SEC-01 — TTS unauthenticated cost risk
- **Category:** Security / Cost  
- **Severity:** Critical (if key present)  
- **Evidence:** Code — [`tts.py`](apps/api/app/api/tts.py) L18–33.  
- **Solution:** Session + rate limit; optional API key for TTS.  
- **Effort:** Small · **Priority:** P0

### SEC-02 — Cookie missing `Secure`
- **Category:** Security  
- **Severity:** High  
- **Evidence:** Code — [`main.py`](apps/api/app/main.py) L73–79.  
- **Solution:** Env-gated `secure=True` on HTTPS.  
- **Effort:** Small · **Priority:** P0

### SEC-03 — CSRF residual under cookie auth
- **Category:** Security  
- **Severity:** Medium  
- **Evidence:** Code — SameSite=lax only; no CSRF token.  
- **Solution:** Accept lax for MVP; add CSRF if cookie auth expands or SameSite policy changes.  
- **Effort:** Medium · **Priority:** P2

### PERF-01 — Process-per-FEN Stockfish
- **Category:** Performance / Scale  
- **Severity:** High  
- **Evidence:** Code — [`stockfish.py`](apps/api/app/engine/stockfish.py) L71–80.  
- **Solution:** Engine pool + fen_cache (cache already helps repeats).  
- **Effort:** Medium · **Priority:** P0

### PERF-02 — `engine_available()` spawns Stockfish on health/meta
- **Category:** Performance  
- **Severity:** Medium  
- **Evidence:** Code — [`stockfish.py`](apps/api/app/engine/stockfish.py) L37–43; [`main.py`](apps/api/app/main.py) L140.  
- **Solution:** Cached boolean with TTL.  
- **Effort:** Small · **Priority:** P0

### PERF-03 — Board thumb serial PNG pipeline
- **Category:** Performance  
- **Severity:** Medium  
- **Evidence:** Code — [`boardThumb.ts`](apps/web/src/lib/boardThumb.ts); [`CardTile.tsx`](apps/web/src/components/CardTile.tsx) size 240; BoardStudio always mounted.  
- **Solution:** Defer enqueue until visible; cap concurrency; consider static fen→svg later.  
- **Effort:** Medium · **Priority:** P1

### PERF-04 — Single global analyze worker
- **Category:** Scalability  
- **Severity:** High at multi-user  
- **Evidence:** Code — [`jobs.py`](apps/api/app/api/jobs.py) `ThreadPoolExecutor(max_workers=1)`.  
- **Solution:** Keep serial per process but queue visibility + horizontal workers with lease; or shorter import windows.  
- **Effort:** Large · **Priority:** P1

### SCALE-01 — Unbounded `_sessions` memory
- **Category:** Scalability  
- **Severity:** High  
- **Evidence:** Code — [`catalog.py`](apps/api/app/catalog.py).  
- **Solution:** LRU/TTL; stop full hydrate for browse.  
- **Effort:** Medium · **Priority:** P0

### SCALE-02 — Soft import/card caps (TOCTOU)
- **Category:** Reliability  
- **Severity:** Medium  
- **Evidence:** Code — [`limits.py`](apps/api/app/limits.py); concurrent creates can race.  
- **Solution:** Transactional check or unique daily constraint.  
- **Effort:** Small · **Priority:** P2

### UX-01 — Browse filters client-side on loaded page only
- **Category:** UX  
- **Severity:** Medium  
- **Evidence:** Code — [`BrowserPage.tsx`](apps/web/src/pages/BrowserPage.tsx) PAGE_SIZE 96; filters after fetch.  
- **Impact:** Incomplete tag lists; “no cards” false negatives.  
- **Solution:** Server-side filter params or load-all for personal libraries under cap.  
- **Effort:** Medium · **Priority:** P1

### UX-02 — Incomplete i18n
- **Category:** UX / i18n  
- **Severity:** Medium  
- **Evidence:** Code — lessons/analyze/puzzles/create/edit still English; core Gym/Cards localized.  
- **Solution:** Continue key extraction by surface.  
- **Effort:** Medium · **Priority:** P2

### UX-03 — Nested interactive controls (a11y)
- **Category:** Accessibility  
- **Severity:** Medium  
- **Evidence:** Code — [`FlashCard.tsx`](apps/web/src/components/FlashCard.tsx), [`CardTile.tsx`](apps/web/src/components/CardTile.tsx) whole face as `role="button"` with nested inputs/links.  
- **Solution:** Separate flip control; don’t wrap interactive children.  
- **Effort:** Medium · **Priority:** P1

### CHESS-01 — Queen-only promotion
- **Category:** Chess logic  
- **Severity:** Medium  
- **Evidence:** Code — Improve/Test path forces `promotion: "q"`.  
- **Impact:** Rare but wrong for underpromotion puzzles.  
- **Solution:** Promotion picker UI.  
- **Effort:** Medium · **Priority:** P2

### CHESS-02 — Lesson analyze orientation locked to white
- **Category:** Chess UX  
- **Severity:** Low–Medium  
- **Evidence:** Code — [`LessonBoard.tsx`](apps/web/src/components/LessonBoard.tsx) analyze forces white.  
- **Solution:** Orient to side to move / user preference.  
- **Effort:** Small · **Priority:** P2

### CHESS-03 — Teaching feedback after mistakes is thin
- **Category:** Chess education  
- **Severity:** Medium  
- **Evidence:** Code — Test shows classification + best line; limited prose “why”.  
- **Impact:** Guess→retry loop without concept learning.  
- **Solution:** Short motif blurb from tags; optional engine PV comment.  
- **Effort:** Medium · **Priority:** P1

### SEO-01 — HashRouter + bare HTML head
- **Category:** SEO / Growth  
- **Severity:** High (for organic growth)  
- **Evidence:** Code — [`App.tsx`](apps/web/src/App.tsx) HashRouter; [`index.html`](apps/web/index.html) title only, no description/OG/canonical; no robots/sitemap.  
- **Solution:** Meta + OG now; later BrowserRouter + prerender for landing.  
- **Effort:** Small (meta) / Large (router) · **Priority:** P1

### QA-01 — No e2e / no CI workflows
- **Category:** Testing  
- **Severity:** High  
- **Evidence:** Code — Vitest/pytest present; no `.github/workflows`; no Playwright.  
- **Solution:** CI pytest + vitest; one smoke e2e import→review.  
- **Effort:** Medium · **Priority:** P0

### QA-02 — Client chess bridge undertested
- **Category:** Testing  
- **Severity:** Medium  
- **Evidence:** Code — Missing tests for `uci.ts`, `cardToPuzzle.ts`, `puzzleFilter.ts`, evaluate HTTP.  
- **Effort:** Medium · **Priority:** P1

---

## 6. UI/UX REVIEW

### Home
- **Works:** Brand-first hero, clear primary/secondary CTAs, practice bridge, course tease.
- **Improve:** Add “Solve a free tactic” as equal or primary path; keep lesson/import as depth.
- **Runtime note:** Local landing loads; fonts/brand feel intentional (Syne / DM Sans).

### Gym
- **Works:** Focus shortlist with Review/Test actions; empty state explains next steps.
- **Fails empty-state activation:** No Tactics trainer button ([`GymPage.tsx`](apps/web/src/pages/GymPage.tsx) L42–48).
- **Improve:** Tertiary already has decks/import when focused—mirror Tactics on empty.

### Cards browse
- **Works:** Source sections, filters, larger boards (after flip-height fix), display tags cleaned.
- **Improve:** URL-synced filters; server filtering; reduce filter chrome density on mobile.

### Review
- **Works:** Flip, grade (Missed/Partly/Got it), my-move/best-move, tactics/analyze handoff.
- **Improve:** A11y of FlashCard; show 1–2 motif labels only (done via `displayTags`).

### Test Yourself
- **Works:** Drag-to-move, evaluate feedback, best-line stepper.
- **Improve:** Click-to-move + keyboard; promotion UI; clearer “why” copy.

### Puzzles (iframe)
- **Works:** Seed Morphy tactics; embed bridge back to Gym curriculum.
- **Improve:** Shared chrome language; English-only header; loading/empty states in parent.

### Design system notes
- Distinct dark EDAMI aesthetic—preserve.
- Avoid adding dashboard clutter to Home.
- Prefer one primary CTA per empty state.

---

## 7. CHESS-SPECIFIC IMPROVEMENTS

| Area | Assessment | Recommendation |
|------|------------|----------------|
| FEN / legal moves | Solid via python-chess / chess.js | Keep; add underpromotion |
| Multi-ply cook lines | Strong uniqueness heuristics | Continue; tune mate-in-1 as excellent (done) |
| Mistake cards | Win% loss severities | Keep detect path separate from cook |
| Puzzle worthiness gate | Can hide tactics handoff | Soften for mates; explain Analyze fallback |
| Opponent replies | Cook/evaluate handle lines | Show ply progress more clearly |
| Hints | Limited | Soft hint = motif name before full solution |
| Difficulty | Tag/deck based, not Elo ladder | Optional rating later—don’t block launch |
| Educational value | Board + engine, thin prose | Motif one-liners after fail |
| Habit loop | FSRS + returning strip | Streak of “sessions started” > vanity ratings early |
| vs Chess.com/Lichess | Different thesis (your games → cards) | Lead with that; don’t compete on puzzle volume first |

**Verified in code, not exhaustive puzzle-solving marathon:** cook/detect tests and import dedup tests exist; full Morphy seed playthrough not exhaustively runtime-audited in this pass.

---

## 8. PERFORMANCE, SECURITY, AND SCALABILITY REVIEW

### Performance (code-predicted; CWV Assumed)
- **Import:** O(plies × games) Stockfish with process spawn — dominant cost.
- **Browse:** Serial board thumb rasterization; larger 240px thumbs increase work.
- **Puzzles route:** Second SPA + second WASM Stockfish while Desk shell remains.
- **Recommendation order:** engine pool → health cache → thumb deferral → code-split Analyze/Improve.

### Security (code-verified)
| Item | Status |
|------|--------|
| Job/card IDOR | Mitigated by session ownership |
| Secrets in repo | Env-based pattern OK |
| TTS abuse | **Open** |
| Cookie Secure | **Open** |
| SQL injection | ORM parameterized — low risk |
| XSS | React escaping default; review any `dangerouslySetInnerHTML` if added |
| GDPR/consent | No analytics found — disclose if added |

### Scalability
- Today: fine for single-tenant / low concurrency demo.
- Tens of thousands users: need accounts, pooled engines, multi-worker jobs with leases, Postgres indexes on `user_id`, session cache eviction, CDN for SPA/WASM.
- **Do not** build Kubernetes before fixing engine pool and activation UX.

---

## 9. TOP 15 RECOMMENDATIONS

| Rank | Change | Benefit | Complexity | Why here |
|-----:|--------|---------|------------|----------|
| 1 | Home + empty Gym → Tactics CTA | Activation | Small | Fixes cold start |
| 2 | Rate-limit / session-bind TTS | Cost safety | Small | Stops wallet drain |
| 3 | Stockfish engine pool | Import/evaluate speed & stability | Medium | Core bottleneck |
| 4 | Cache `engine_available` | Cheap win on every health hit | Small | Easy reliability |
| 5 | Cookie `Secure` in prod | Session safety | Small | Table stakes HTTPS |
| 6 | Session catalog LRU/TTL | Memory safety | Medium | Multi-user readiness |
| 7 | CI: pytest + vitest | Regression safety | Small | Unblocks confident shipping |
| 8 | Smoke e2e import→review | Catches broken loop | Medium | Highest-value path |
| 9 | Meta description + OG tags | Shares/SEO floor | Small | Growth baseline |
| 10 | Motif “why” after failed Test move | Learning | Medium | Differentiates from guess-apps |
| 11 | Soften tactics worthiness / explain Analyze | Continuity | Small | Fewer dead ends |
| 12 | Server-side or full-load browse filters | Trust in Cards UI | Medium | Avoid false empties |
| 13 | Fix FlashCard/CardTile a11y structure | Inclusive UX | Medium | WCAG risk |
| 14 | Optional account or louder export | Retention | Large | Progress portability |
| 15 | Unifyмент BrowserRouter/prerender decision | SEO strategy | Large | After meta tags |

---

## 10. QUICK WINS

1. Empty Gym + Home: link to `/puzzles` (or `/#/puzzles`).
2. `secure=True` on session cookie when `ENV=production` / HTTPS.
3. Rate limit TTS (e.g. 20/day/session).
4. Memoize `engine_available` for 60s.
5. `index.html`: meta description, `og:title`, `og:description`, favicon.
6. `public/robots.txt` allowing `/` (note hash routes still limited).
7. GitHub Action: `pytest` + `vitest` on PR.
8. Promote deck export on Cards clear / new device warning.
9. Test Yourself: show `formatTagLabel` motifs after miss (data already on card).
10. Health endpoint: don’t spawn Stockfish every time.

---

## 11. STRATEGIC ROADMAP

### Phase 1 — Critical fixes & high-impact quick wins (1–2 weeks)
- Activation CTAs (Home/Gym → Tactics)
- TTS limits, Secure cookie, engine_available cache
- CI green
- OG/meta
- Session cache bound (minimum viable LRU)

**Dependencies:** none blocking; do in parallel.

### Phase 2 — UX, product quality, performance (2–6 weeks)
- Engine pool
- Browse filter correctness
- Teaching feedback after Test misses
- A11y flashcard/tile
- Complete i18n for lessons/puzzles chrome
- Client chess bridge unit tests + one e2e

**Dependencies:** engine pool before promising faster imports in marketing.

### Phase 3 — Architecture & growth (1–3 months)
- Accounts or sync
- Unify tactics UX (reduce iframe dual-stack)
- BrowserRouter + prerender for Learn/Home
- Horizontal job workers
- Optional Elo/streak systems **after** activation is healthy

**Do not** prioritize: vanity social features, full Chess.com classification clone, multi-region infra.

---

## 12. RECOMMENDED TEST PLAN

### Automate soon
1. **Import dedup regression** — Chess.com Link uniqueness (exists); extend 10-then-30 card counts.
2. **`classify_move`** — BEST, EQUIVALENT, REPEATED_MISTAKE, NEW_MOVE with mocked engine.
3. **`POST /v1/evaluate`** HTTP + session ownership.
4. **`cardToPuzzle` / `puzzleFilter` / flip** — black-to-move flip consistency.
5. **`displayTags`** — rejects cook/only_move_ish (exists).
6. **Job ownership** — cross-session 404 (exists).
7. **TTS** — 429 after N calls once limits added.
8. **Cookie Secure** — assertion in prod settings test.

### E2E smoke
1. Open `/` → click Tactics (once CTA exists) → solve one seed puzzle.
2. Upload sample PGN → wait job → open card → Review grade → Test move.
3. Locale toggle EN↔ES on Gym chrome.
4. Mobile viewport: browse boards usable; nav reachable.

### Manual / exploratory
1. Underpromotion positions.
2. Rapid double-clicks on evaluate.
3. Clear cookies mid-session.
4. Import while another job queued (message clarity).
5. Screen reader pass on Review flashcard.
6. Lighthouse CWV on production URL (not done in this audit).

### Not verified here
- Production Render latency, disk backup restores, dependency CVE scan (`pip-audit`/`npm audit` not run in this pass).

---

## 13. FINAL VERDICT

### Is this website ready for real users?
**Ready for invited / beta users** who understand “import your games and study.”  
**Not ready** for broad consumer launch marketing as a general puzzle destination until cold-start tactics, cost/CPU guards, and basic SEO/CI are in place.

### Three biggest weaknesses
1. Cold start does not deliver a puzzle quickly.  
2. Server engine/session cost model will not survive concurrent use.  
3. No durable identity; progress is brittle.

### Three strongest qualities
1. Coherent Learn / Gym / Cards product architecture.  
2. Serious chess-card pipeline (cook + detect + FSRS).  
3. Differentiated thesis: *your games and academy content → manageable study*.

### What should be fixed first?
Activation CTAs + TTS/Secure cookie + engine_available cache + CI.

### What should NOT be changed?
- Learn/Gym/Cards IA  
- Cook vs detect separation  
- FSRS Review loop  
- Brand-forward Home composition (don’t turn Home into a dashboard)

### What would most improve UX?
A frictionless “solve now” path that still funnels winners into import/Gym depth.

### Biggest technical risk?
Stockfish process-per-FEN combined with unbounded session memory under multi-user load (and TTS cost if key enabled).

### If only one week
1. Home/Gym → Tactics CTA  
2. TTS rate limit + Secure cookie + engine_available cache  
3. Meta/OG + CI pytest/vitest  
4. Warn users that progress is browser-local / promote export  

### If one month
Week-1 items, plus: engine pool, session LRU, browse filter fix, Test “why” motif feedback, a11y flashcard fix, evaluate/cardToPuzzle tests, one Playwright smoke, i18n for puzzles chrome.

---

## Appendix A — Architecture snapshot

```
Browser (HashRouter SPA)
  ├─ /#/           Home
  ├─ /#/library    Learn
  ├─ /#/gym        Gym focus
  ├─ /#/cards/*    Browse / Import / Review / Test / Decks
  └─ /#/puzzles    iframe → /puzzles (Relaxed SPA)

API (FastAPI)
  ├─ /v1/jobs*     Import + analyze (1 worker)
  ├─ /v1/cards|study|evaluate|stats|decks|packs|tts
  └─ /puzzles-api  Seed puzzle catalog

Storage: SQLite/Postgres (cards, jobs, fen_cache) + demo JSON seed
Engine: Stockfish (server) + WASM (client)
Identity: grc_session cookie → user_id s:{sid}
```

## Appendix B — Disclosure

- **No production penetration testing** was performed.  
- **Core Web Vitals** on production were not measured in this pass.  
- **Dependency CVE databases** were not queried.  
- Local stack (Vite/API) was used for prior UX observation; this report’s security/scale findings are primarily **code-verified**.  
- Competitor references (Chess.com / Lichess) use publicly documented patterns (e.g. Chess.com Expected Points / Brilliant-as-sacrifice), not private reverse engineering.

---

*End of audit. No application code was changed. Next step: jointly prioritize Phase 1 items for implementation.*
