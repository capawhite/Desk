import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { LessonBoard, type LessonBoardMode, type LessonSaveRequest } from "../components/LessonBoard";
import { MoveNav } from "../components/MoveNav";
import { SaveCardSheet, type SaveCardDraft } from "../components/SaveCardSheet";
import { useT } from "../i18n";
import { watchBoardWidth } from "../lib/fitBoardWidth";
import { loadArticleLesson } from "../lib/lesson/articleCatalog";
import { mainlineStep, occurrenceIndex, resolveMainlineCursor } from "../lib/lesson/articleNav";
import { useLessonSpeech, type SpeechChunk } from "../lib/lesson/lessonSpeech";
import { articleCardFacing, lessonTag } from "../lib/lesson/saveCardContext";
import type { ArticleBlock, ArticleInline, ArticleLesson, ArticleMoveNode } from "../lib/lesson/types";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function findBlock(lesson: ArticleLesson, blockId: string | null): ArticleBlock | null {
  if (!blockId) return null;
  for (const ch of lesson.chapters) {
    const block = ch.blocks.find((b) => b.id === blockId);
    if (block) return block;
  }
  return null;
}

function mainlineOf(block: ArticleBlock): string[] | null {
  if (block.type === "game") return block.mainline;
  if (block.type === "position") return block.mainline ?? null;
  return null;
}

function firstGameBlock(chapter: { blocks: ArticleBlock[] } | null): ArticleBlock | null {
  if (!chapter) return null;
  return chapter.blocks.find((b) => b.type === "game" && b.mainline.length > 0) ?? null;
}

function nodesOf(block: ArticleBlock): Record<string, ArticleMoveNode> {
  if (block.type === "game") return block.nodes;
  if (block.type === "position") return block.nodes ?? {};
  return {};
}

function bodyOf(block: ArticleBlock): ArticleInline[] {
  if (block.type === "game") return block.body;
  if (block.type === "position") return block.body ?? [];
  if (block.type === "prose") return block.inlines;
  return [];
}

function startFenOf(block: ArticleBlock, fallback: string): string {
  if (block.type === "game") return block.startFen || fallback;
  if (block.type === "position") return block.fen || fallback;
  return fallback;
}

export function ArticleLessonPage() {
  const t = useT();
  const { lessonId = "lesson-caro-avance" } = useParams();
  const [lesson, setLesson] = useState<ArticleLesson | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const articleRef = useRef<HTMLElement>(null);

  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [activeInlineIndex, setActiveInlineIndex] = useState<number | null>(null);
  const [activeFen, setActiveFen] = useState(lesson?.initialFen ?? START_FEN);
  const [activeUci, setActiveUci] = useState<string | null>(null);
  const [boardWidth, setBoardWidth] = useState(400);
  const [boardMode, setBoardMode] = useState<LessonBoardMode>("watch");
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [saveDraft, setSaveDraft] = useState<(SaveCardDraft & { key: number }) | null>(null);
  const navRef = useRef<{
    blockId: string | null;
    nodeId: string | null;
    inlineIndex: number | null;
  }>({
    blockId: null,
    nodeId: null,
    inlineIndex: null,
  });

  useEffect(() => {
    let live = true;
    setLesson(null);
    setLoadError(null);
    setActiveBlockId(null);
    setActiveInlineIndex(null);
    setActiveNodeId(null);
    setBoardMode("watch");
    loadArticleLesson(lessonId)
      .then((data) => {
        if (!live) return;
        setLesson(data);
        if (data) setActiveFen(data.initialFen);
        else setLoadError(t("lesson.notFound"));
      })
      .catch((err: unknown) => {
        if (live) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      live = false;
    };
  }, [lessonId, t]);

  useEffect(
    () =>
      watchBoardWidth(setBoardWidth, {
        max: 400,
        min: 260,
        widthPad: 48,
        heightChrome: 320,
      }),
    [],
  );

  const claseParam = params.get("clase");
  const chapterFromQuery = useMemo(() => {
    if (!lesson) return null;
    const n = Number(claseParam);
    if (!Number.isFinite(n)) return lesson.chapters[0] ?? null;
    return lesson.chapters.find((c) => c.number === n) ?? lesson.chapters[0] ?? null;
  }, [lesson, claseParam]);

  useEffect(() => {
    if (!chapterFromQuery) return;
    const el = document.getElementById(chapterFromQuery.id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [chapterFromQuery?.id]);

  const selectNode = useCallback(
    (block: ArticleBlock, nodeId: string | null, inlineIndex: number | null = null) => {
      if (!lesson) return;
      navRef.current = { blockId: block.id, nodeId, inlineIndex };
      setActiveBlockId(block.id);
      setActiveNodeId(nodeId);
      setActiveInlineIndex(inlineIndex);
      if (!nodeId) {
        setActiveFen(startFenOf(block, lesson.initialFen));
        setActiveUci(block.type === "position" ? block.lastMoveUci ?? null : null);
        return;
      }
      const node = nodesOf(block)[nodeId];
      if (!node) return;
      setActiveFen(node.fenAfter);
      setActiveUci(node.uci);
    },
    [lesson],
  );

  const revealNavTarget = useCallback(
    (blockId: string, nodeId: string | null, inlineIndex: number | null) => {
      const root = articleRef.current;
      if (!root) return;
      const el =
        inlineIndex != null
          ? root.querySelector<HTMLElement>(`[data-block="${blockId}"][data-inline="${inlineIndex}"]`)
          : nodeId
            ? root.querySelector<HTMLElement>(`button[data-block="${blockId}"][data-node="${nodeId}"]`)
            : root.querySelector<HTMLElement>(`[data-game-head="${blockId}"]`);
      if (!el) return;
      if ("focus" in el && typeof (el as HTMLElement).focus === "function") {
        (el as HTMLElement).focus({ preventScroll: true });
      }
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
    [],
  );

  const onSpeechChunk = useCallback(
    (chunk: SpeechChunk) => {
      if (!lesson) return;
      const block = findBlock(lesson, chunk.blockId);
      if (!block) return;
      if (chunk.kind === "move" && chunk.nodeId) {
        selectNode(block, chunk.nodeId, chunk.inlineIndex);
      }
      revealNavTarget(chunk.blockId, chunk.nodeId ?? null, chunk.inlineIndex);
    },
    [lesson, selectNode, revealNavTarget],
  );

  const speech = useLessonSpeech(onSpeechChunk);

  function onMoveClick(block: ArticleBlock, nodeId: string, inlineIndex: number) {
    speech.stop();
    selectNode(block, nodeId, inlineIndex);
  }

  const resolveNavBlock = useCallback(() => {
    if (!lesson) return null;
    let block = findBlock(lesson, navRef.current.blockId);
    if (!block || !mainlineOf(block)?.length) {
      block = firstGameBlock(chapterFromQuery) ?? firstGameBlock(lesson.chapters[0] ?? null);
    }
    if (!block) return null;
    const line = mainlineOf(block);
    if (!line?.length) return null;
    return { block, line };
  }, [lesson, chapterFromQuery]);

  const stepMainline = useCallback(
    (delta: -1 | 1) => {
      const resolved = resolveNavBlock();
      if (!resolved) return;
      speech.stop();
      const { block, line } = resolved;
      const fromIndex = navRef.current.blockId === block.id ? navRef.current.inlineIndex : null;
      const currentId = navRef.current.blockId === block.id ? navRef.current.nodeId : null;
      const next = mainlineStep(line, nodesOf(block), currentId, delta);
      if (next === undefined) return;
      const idx = next ? occurrenceIndex(bodyOf(block), next, fromIndex, delta) : null;
      selectNode(block, next, idx);
      revealNavTarget(block.id, next, idx);
    },
    [resolveNavBlock, selectNode, revealNavTarget, speech.stop],
  );

  const jumpMainlinePly = useCallback(
    (ply: number) => {
      const resolved = resolveNavBlock();
      if (!resolved) return;
      speech.stop();
      const { block, line } = resolved;
      if (ply <= 0) {
        selectNode(block, null, null);
        revealNavTarget(block.id, null, null);
        return;
      }
      const clamped = Math.max(1, Math.min(line.length, ply));
      const nodeId = line[clamped - 1];
      const fromIndex = navRef.current.blockId === block.id ? navRef.current.inlineIndex : null;
      const idx = occurrenceIndex(bodyOf(block), nodeId, fromIndex, 1);
      selectNode(block, nodeId, idx);
      revealNavTarget(block.id, nodeId, idx);
    },
    [resolveNavBlock, selectNode, revealNavTarget, speech.stop],
  );

  const mainlinePly = useMemo(() => {
    const resolved = resolveNavBlock();
    if (!resolved) return null;
    const currentId = activeBlockId === resolved.block.id ? activeNodeId : null;
    const { index } = resolveMainlineCursor(resolved.line, nodesOf(resolved.block), currentId);
    return { ply: index + 1, max: resolved.line.length };
  }, [resolveNavBlock, activeBlockId, activeNodeId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      if (boardMode !== "watch") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        if (speech.status === "playing") speech.pause();
        else if (speech.status === "paused") speech.resume();
        else if (chapterFromQuery) void speech.play(chapterFromQuery);
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      stepMainline(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boardMode, stepMainline, speech, chapterFromQuery]);

  function goChapter(number: number) {
    speech.stop();
    setParams({ clase: String(number) }, { replace: true });
  }

  if (loadError) {
    return (
      <main className="page lesson-page">
        <p className="muted">{loadError}</p>
        <Link to="/library">{t("lesson.backToCourses")}</Link>
      </main>
    );
  }

  if (!lesson) {
    return (
      <main className="page lesson-page">
        <p className="muted">{t("lesson.loading")}</p>
      </main>
    );
  }

  const activeBlock = findBlock(lesson, activeBlockId);
  const cardFacing = activeBlock
    ? articleCardFacing(activeBlock, activeNodeId, lesson.initialFen)
    : { fen: activeFen, suggestedBestUci: activeUci, annotation: "" };
  const saveTags = [lessonTag(lesson.id)];

  return (
    <main className="page lesson-page article-lesson-page">
      <header className="lesson-header">
        <p className="brand">
          <Link className="back" to="/library">
            {t("lesson.backCourses")}
          </Link>
        </p>
        <h1 className="lesson-title">{lesson.title}</h1>
        <p className="lesson-desc muted">{lesson.description}</p>
        <p className="home-tertiary-links">
          <Link to="/gym">{t("lesson.reviewInGym")}</Link>
          {" · "}
          <Link to="/library">{t("series.allCourses")}</Link>
        </p>
        <div className="article-listen" role="group" aria-label={t("lesson.voiceReader")}>
          {speech.status === "playing" ? (
            <button type="button" className="home-cta" onClick={() => speech.pause()}>
              {t("lesson.pause")}
            </button>
          ) : speech.status === "paused" ? (
            <button type="button" className="home-cta home-cta-primary" onClick={() => speech.resume()}>
              {t("lesson.resume")}
            </button>
          ) : (
            <button
              type="button"
              className="home-cta home-cta-primary"
              onClick={() => chapterFromQuery && void speech.play(chapterFromQuery)}
            >
              {t("lesson.listen")}
            </button>
          )}
          {speech.status === "idle" ? (
            <button
              type="button"
              className="home-cta"
              onClick={() => {
                if (!chapterFromQuery) return;
                const from = navRef.current.blockId
                  ? { blockId: navRef.current.blockId, inlineIndex: navRef.current.inlineIndex }
                  : undefined;
                void speech.play(chapterFromQuery, from);
              }}
            >
              {t("lesson.fromHere")}
            </button>
          ) : (
            <button type="button" className="home-cta" onClick={() => speech.stop()}>
              {t("lesson.stop")}
            </button>
          )}
          <label className="article-listen-notes">
            <input
              type="checkbox"
              checked={speech.includeNotes}
              onChange={(e) => speech.setIncludeNotes(e.target.checked)}
            />
            {t("lesson.readNotes")}
          </label>
          {speech.voiceError ? <span className="muted">{speech.voiceError}</span> : null}
        </div>
      </header>

      <nav className="article-toc" aria-label={t("lesson.chapters")}>
        {lesson.chapters.map((ch) => (
          <button
            key={ch.id}
            type="button"
            className={`article-toc-item${chapterFromQuery?.id === ch.id ? " is-active" : ""}`}
            onClick={() => goChapter(ch.number)}
          >
            {ch.number}. {ch.title}
            {ch.draft ? <span className="article-draft">{t("lesson.draft")}</span> : null}
          </button>
        ))}
      </nav>

      <div className="lesson-layout article-layout">
        <article className="lesson-media article-body" ref={articleRef} aria-label={t("lesson.lessonText")}>
          {lesson.chapters.map((ch) => (
            <section key={ch.id} id={ch.id} className="article-chapter">
              <h2 className="article-chapter-title">
                {t("lesson.chapterHeading", { n: ch.number, title: ch.title })}
              </h2>
              {ch.blocks.map((block) => (
                <ArticleBlockView
                  key={block.id}
                  block={block}
                  activeBlockId={activeBlockId}
                  activeInlineIndex={activeInlineIndex}
                  speakingBlockId={speech.current?.blockId ?? null}
                  speakingInlineIndex={speech.current?.inlineIndex ?? null}
                  onMoveClick={onMoveClick}
                  onSelectStart={() => {
                    speech.stop();
                    selectNode(block, null, null);
                  }}
                />
              ))}
            </section>
          ))}
        </article>

        <LessonBoard
          fen={activeFen}
          lastMoveUci={activeUci}
          orientation={lesson.orientation}
          boardWidth={boardWidth}
          onModeChange={setBoardMode}
          onFreeze={() => speech.pause()}
          watchFooter={
            <>
              {mainlinePly && boardMode === "watch" && (
                <MoveNav
                  ply={mainlinePly.ply}
                  min={0}
                  max={mainlinePly.max}
                  onChange={jumpMainlinePly}
                />
              )}
              <p className="lesson-move muted">{t("lesson.navHint")}</p>
              <div className="lesson-save-row">
                <button
                  type="button"
                  className="home-cta"
                  disabled={!cardFacing.fen}
                  onClick={() => {
                    speech.pause();
                    setSaveDraft({
                      key: Date.now(),
                      fen: cardFacing.fen,
                      suggestedBestUci: cardFacing.suggestedBestUci,
                      defaultTags: saveTags,
                      annotation: cardFacing.annotation,
                      lessonId: lesson.id,
                      source: "pdf",
                      sourceLabel: lesson.title,
                    });
                  }}
                >
                  {t("lesson.createCardFromPosition")}
                </button>
              </div>
            </>
          }
          onSavePosition={(req: LessonSaveRequest) => {
            speech.pause();
            setSaveDraft({
              key: Date.now(),
              fen: req.fen,
              suggestedBestUci: req.suggestedBestUci,
              defaultTags: saveTags,
              annotation:
                req.mode === "play"
                  ? t("lesson.fromPlayAnnotation", { title: lesson.title })
                  : t("lesson.fromAnalyzeAnnotation", { title: lesson.title }),
              lessonId: lesson.id,
              source: req.mode,
              sourceLabel: lesson.title,
            });
          }}
        />
      </div>

      {saveDraft && (
        <SaveCardSheet
          key={saveDraft.key}
          fen={saveDraft.fen}
          suggestedBestUci={saveDraft.suggestedBestUci}
          defaultTags={saveDraft.defaultTags}
          annotation={saveDraft.annotation}
          lessonId={saveDraft.lessonId}
          source={saveDraft.source}
          sourceLabel={saveDraft.sourceLabel}
          onClose={() => setSaveDraft(null)}
        />
      )}
    </main>
  );
}

function ArticleBlockView({
  block,
  activeBlockId,
  activeInlineIndex,
  speakingBlockId,
  speakingInlineIndex,
  onMoveClick,
  onSelectStart,
}: {
  block: ArticleBlock;
  activeBlockId: string | null;
  activeInlineIndex: number | null;
  speakingBlockId: string | null;
  speakingInlineIndex: number | null;
  onMoveClick: (block: ArticleBlock, nodeId: string, inlineIndex: number) => void;
  onSelectStart: () => void;
}) {
  const t = useT();
  const headSpeaking = speakingBlockId === block.id && speakingInlineIndex == null;
  const inlineProps = {
    block,
    activeBlockId,
    activeInlineIndex,
    speakingBlockId,
    speakingInlineIndex,
    onMoveClick,
  };
  if (block.type === "prose") {
    return (
      <p className="article-prose">
        <Inlines inlines={block.inlines} {...inlineProps} />
      </p>
    );
  }
  if (block.type === "position") {
    return (
      <div className="article-game">
        <button
          type="button"
          className={`article-game-head${headSpeaking ? " is-speaking" : ""}`}
          data-game-head={block.id}
          onClick={onSelectStart}
        >
          <strong>{t("lesson.position")}</strong>
          {block.caption ? <span className="article-game-event">{block.caption}</span> : null}
          {block.needsReview ? <span className="article-draft">{t("lesson.needsReview")}</span> : null}
        </button>
        {block.body && block.body.length > 0 && (
          <p className="article-prose">
            <Inlines inlines={block.body} {...inlineProps} />
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="article-game">
      <button
        type="button"
        className={`article-game-head${headSpeaking ? " is-speaking" : ""}`}
        data-game-head={block.id}
        onClick={onSelectStart}
      >
        <strong>
          {block.white} {t("common.vs")} {block.black}
        </strong>
        {block.event ? <span className="article-game-event">{block.event}</span> : null}
        {block.result ? <span className="article-game-result">{block.result}</span> : null}
        {block.needsReview ? <span className="article-draft">{t("lesson.needsReview")}</span> : null}
      </button>
      <p className="article-prose">
        <Inlines inlines={block.body} {...inlineProps} />
      </p>
    </div>
  );
}

function Inlines({
  inlines,
  block,
  activeBlockId,
  activeInlineIndex,
  speakingBlockId,
  speakingInlineIndex,
  onMoveClick,
}: {
  inlines: ArticleInline[];
  block: ArticleBlock;
  activeBlockId: string | null;
  activeInlineIndex: number | null;
  speakingBlockId: string | null;
  speakingInlineIndex: number | null;
  onMoveClick: (block: ArticleBlock, nodeId: string, inlineIndex: number) => void;
}) {
  const mainlineIds = new Set(mainlineOf(block) ?? []);
  return (
    <>
      {inlines.map((part, i) => {
        const isSpeaking = speakingBlockId === block.id && speakingInlineIndex === i;
        if (part.type === "text") {
          return (
            <span
              key={i}
              data-block={block.id}
              data-inline={i}
              className={isSpeaking ? "is-speaking" : undefined}
            >
              {part.text}
            </span>
          );
        }
        if (part.type === "result") {
          return (
            <span
              key={i}
              data-block={block.id}
              data-inline={i}
              className={`article-result${isSpeaking ? " is-speaking" : ""}`}
            >
              {part.text}
            </span>
          );
        }
        const node = nodesOf(block)[part.nodeId];
        const san = node?.san ?? part.nodeId;
        const isActive = activeBlockId === block.id && activeInlineIndex === i;
        const onMain = mainlineIds.has(part.nodeId);
        return (
          <button
            key={i}
            type="button"
            className={`article-move${onMain ? " is-mainline" : ""}${isActive ? " is-active" : ""}${isSpeaking ? " is-speaking" : ""}`}
            data-node={part.nodeId}
            data-block={block.id}
            data-inline={i}
            onClick={() => onMoveClick(block, part.nodeId, i)}
          >
            {san}
          </button>
        );
      })}
    </>
  );
}
