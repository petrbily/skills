import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router";

import { AcBar } from "../components/ac-bar";
import { CommitPicker } from "../components/commit-picker";
import { NotesColumn } from "../components/notes-column";
import { CommitMessage, ReportHeader } from "../components/report-header";
import { Sidebar, type SidebarMode } from "../components/sidebar";
import { DiffView, type Reveal, type Viewport } from "../diff/diff-view";
import {
  DEFAULT_NOTE_HEIGHT,
  activeBlockId as pickActive,
  canvasHeight,
  layoutNotes,
} from "../diff/note-layout";
import { ReportLoadError, fetchFileContent, fetchReport } from "../report/api";
import {
  acCoverage,
  blocksInFile,
  contentPath,
  orderedBlocks,
  reportForCommit,
  visibleCommits,
} from "../report/derive";
import type { CodeRef, CommitView, FileEntry, Report } from "../report/schema";
import type { ValidationIssue } from "../report/validate";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string; issues: ValidationIssue[] }
  | { status: "ready"; report: Report };

export function ReportRoute() {
  const params = useParams();
  const project = params.project ?? "";
  const iid = Number(/^mr-(\d+)$/.exec(params.mr ?? "")?.[1] ?? Number.NaN);
  const snapshot = params.snapshot ?? "";
  // Keyed by URL so a new snapshot starts from a fresh loading state.
  return (
    <ReportLoader
      key={`${project}/${iid}/${snapshot}`}
      project={project}
      iid={iid}
      snapshot={snapshot}
    />
  );
}

function ReportLoader(props: { project: string; iid: number; snapshot: string }) {
  const { project, iid, snapshot } = props;
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetchReport(project, iid, snapshot)
      .then((report) => !cancelled && setState({ status: "ready", report }))
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : String(error),
          issues: error instanceof ReportLoadError ? error.issues : [],
        });
      });
    return () => {
      cancelled = true;
    };
  }, [project, iid, snapshot]);

  if (state.status === "loading") {
    return <p className="text-content-muted p-6 text-sm">Loading report…</p>;
  }
  if (state.status === "error") {
    return (
      <div className="space-y-2 p-6">
        <h1 className="font-semibold">{state.message}</h1>
        <ul className="text-content-muted list-disc pl-5 font-mono text-xs">
          {state.issues.map((issue) => (
            <li key={`${issue.path}:${issue.message}`}>
              {issue.path}: {issue.message}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return <ReportScreen report={state.report} />;
}

type Contents = { path: string; original: string | null; modified: string | null };

function sameHeights(a: Map<string, number>, b: Map<string, number>) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

const visitedKey = (report: Report) =>
  `mr-report:opened:${report.mr.project}/${report.mr.iid}/${report.snapshotId}`;

function loadVisited(report: Report): Set<string> {
  try {
    const raw = localStorage.getItem(visitedKey(report));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveVisited(report: Report, opened: Set<string>): Set<string> {
  try {
    localStorage.setItem(visitedKey(report), JSON.stringify([...opened]));
  } catch {
    // storage unavailable: the marks last for this page only
  }
  return opened;
}

/**
 * The commit picker and the view of the selected commit (or of All changes).
 * The selection lives in the URL (`?commit=<sha>`); commits already opened are
 * remembered per snapshot in local storage.
 */
function ReportScreen({ report }: { report: Report }) {
  const [params, setParams] = useSearchParams();
  const [showMerges, setShowMerges] = useState(false);
  // Kept here, outside the per-commit view, so stepping through commits keeps
  // the sidebar on the file tree (or on blocks).
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>("groups");

  const requested = params.get("commit");
  const commit = report.commits.find((c) => c.sha === requested) ?? null;
  const [visited, setVisited] = useState(() => {
    const opened = loadVisited(report);
    return commit ? saveVisited(report, new Set(opened).add(commit.sha)) : opened;
  });
  const shown = visibleCommits(report, showMerges || Boolean(commit?.fromTarget));
  const hiddenMerges = report.commits.filter((c) => c.fromTarget).length;
  const view = commit ? (reportForCommit(report, commit.sha) ?? report) : report;

  const select = useCallback(
    (sha: string | null) => {
      setParams(sha ? { commit: sha } : {}, { replace: false });
      if (sha) setVisited((opened) => saveVisited(report, new Set(opened).add(sha)));
    },
    [setParams, report],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      // Option is allowed: Czech and other Mac layouts type brackets with it.
      if (e.metaKey || e.ctrlKey || (e.key !== "[" && e.key !== "]")) return;
      const order: (string | null)[] = [null, ...shown.map((c) => c.sha)];
      const index = order.indexOf(commit?.sha ?? null);
      const next = e.key === "]" ? order[index + 1] : order[index - 1];
      if (next !== undefined && index !== -1) select(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, commit, select]);

  const authoredCount = report.commits.filter((c) => !c.fromTarget).length;
  const picker =
    authoredCount >= 2 || commit ? (
      <CommitPicker
        commits={shown}
        selected={commit?.sha ?? null}
        visited={visited}
        onSelect={select}
        hiddenMerges={showMerges ? 0 : hiddenMerges}
        showMerges={showMerges}
        onToggleMerges={() => setShowMerges((on) => !on)}
        target={report.mr.targetBranch}
      />
    ) : null;

  return (
    <ReportView
      key={commit?.sha ?? "all"}
      report={view}
      commit={commit}
      picker={picker}
      mode={sidebarMode}
      onModeChange={setSidebarMode}
    />
  );
}

function ReportView({
  report,
  commit,
  picker,
  mode,
  onModeChange,
}: {
  report: Report;
  commit: CommitView | null;
  picker: ReactNode;
  mode: SidebarMode;
  onModeChange: (mode: SidebarMode) => void;
}) {
  const ordered = useMemo(() => orderedBlocks(report), [report]);
  const byId = useMemo(() => new Map(report.blocks.map((b) => [b.id, b])), [report]);
  const coverage = useMemo(() => acCoverage(report), [report]);
  const first = ordered[0];

  const [selectedPath, setSelectedPath] = useState<string | null>(
    first?.ranges[0]?.path ?? report.files[0]?.path ?? null,
  );
  const [activeId, setActiveId] = useState<string | null>(first?.id ?? null);
  const [highlightedAcId, setHighlightedAcId] = useState<string | null>(null);
  const [contextOpen, setContextOpen] = useState(false);
  const nonce = useRef(1);
  const [reveal, setReveal] = useState<Reveal | null>(
    first ? { blockId: first.id, nonce: 0 } : null,
  );
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [heights, setHeights] = useState<Map<string, number>>(new Map());
  const [contents, setContents] = useState<Contents | null>(null);
  // A picked block stays active until the reader scrolls. The diff's own
  // reveal scrolls report where they landed (onRevealed) and do not count.
  const pinned = useRef<{ scrollTop: number | null } | null>(null);

  const file: FileEntry | null =
    report.files.find((f) => f.path === selectedPath) ?? null;
  const items = useMemo(
    () => (selectedPath ? blocksInFile(report, selectedPath) : []),
    [report, selectedPath],
  );

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    const load = (side: "old" | "new") => {
      if (file.kind === "binary") return Promise.resolve(null);
      if (side === "old" && file.status === "added") return Promise.resolve(null);
      if (side === "new" && file.status === "deleted") return Promise.resolve(null);
      const { project, iid } = report.mr;
      return fetchFileContent(
        project,
        iid,
        report.snapshotId,
        side,
        contentPath(file, side),
        commit?.sha,
      );
    };
    Promise.all([load("old"), load("new")])
      .then(([original, modified]) => {
        if (!cancelled) setContents({ path: file.path, original, modified });
      })
      .catch(() => {
        if (!cancelled) setContents({ path: file.path, original: null, modified: null });
      });
    return () => {
      cancelled = true;
    };
  }, [file, report, commit]);

  const goToPath = useCallback(
    (path: string | null) => {
      if (path !== selectedPath) setViewport(null);
      setSelectedPath(path);
    },
    [selectedPath],
  );

  const selectBlock = useCallback(
    (id: string) => {
      const block = byId.get(id);
      if (!block) return;
      goToPath(block.ranges[0]?.path ?? null);
      setActiveId(id);
      setReveal({ blockId: id, nonce: nonce.current++ });
      pinned.current = { scrollTop: null };
    },
    [byId, goToPath],
  );

  const selectFile = useCallback(
    (path: string) => {
      goToPath(path);
      const firstInFile = blocksInFile(report, path)[0];
      setActiveId(firstInFile?.block.id ?? null);
      setReveal(
        firstInFile ? { blockId: firstInFile.block.id, nonce: nonce.current++ } : null,
      );
      pinned.current = firstInFile ? { scrollTop: null } : null;
    },
    [goToPath, report],
  );

  const openRef = useCallback(
    (ref: CodeRef) => {
      if (!report.files.some((f) => f.path === ref.path)) return;
      goToPath(ref.path);
      const covering = blocksInFile(report, ref.path).find(({ block }) =>
        block.ranges.some(
          (r) =>
            r.path === ref.path &&
            r.new &&
            ref.line >= r.new.start &&
            ref.line <= r.new.end,
        ),
      );
      if (covering) setActiveId(covering.block.id);
      setReveal({ side: "new", line: ref.line, nonce: nonce.current++ });
      pinned.current = { scrollTop: null };
    },
    [goToPath, report],
  );

  const selectAc = useCallback(
    (acId: string) => {
      if (highlightedAcId === acId) {
        setHighlightedAcId(null);
        return;
      }
      setHighlightedAcId(acId);
      const firstBlock = coverage.find((c) => c.ac.id === acId)?.blockIds[0];
      if (firstBlock) selectBlock(firstBlock);
    },
    [coverage, highlightedAcId, selectBlock],
  );

  const selectUncovered = useCallback(() => {
    const target = report.files.find((f) => f.uncovered.length > 0 || f.noNote);
    if (!target) return;
    goToPath(target.path);
    const span = target.uncovered[0];
    setReveal(
      span ? { side: span.side, line: span.start, nonce: nonce.current++ } : null,
    );
    pinned.current = span ? { scrollTop: null } : null;
  }, [goToPath, report]);

  const onViewport = useCallback(
    (v: Viewport) => {
      setViewport(v);
      const pin = pinned.current;
      if (pin) {
        if (pin.scrollTop === null) return; // the reveal has not landed yet
        if (Math.abs(v.scrollTop - pin.scrollTop) < 4) return;
        pinned.current = null;
      }
      const next = pickActive(
        items.map(({ block }) => ({
          id: block.id,
          anchorTop: v.anchorTops.get(block.id) ?? 0,
        })),
        v.scrollTop,
        v.viewportHeight,
      );
      if (next) setActiveId(next);
    },
    [items],
  );

  const onRevealed = useCallback((scrollTop: number) => {
    pinned.current = { scrollTop };
  }, []);

  const onHeights = useCallback((next: Map<string, number>) => {
    setHeights((prev) => (sameHeights(prev, next) ? prev : next));
  }, []);

  const positions = useMemo(() => {
    if (!viewport) return null;
    const placed = layoutNotes(
      items.map(({ block }) => ({
        id: block.id,
        anchorTop: viewport.anchorTops.get(block.id) ?? 0,
        height: heights.get(block.id) ?? DEFAULT_NOTE_HEIGHT,
      })),
      8,
      activeId,
    );
    return new Map(placed.map((p) => [p.id, p.top]));
  }, [viewport, items, heights, activeId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || (e.key !== "j" && e.key !== "k")) return;
      const index = ordered.findIndex((b) => b.id === activeId);
      const next =
        e.key === "j"
          ? ordered[Math.min(index + 1, ordered.length - 1)]
          : ordered[Math.max(index - 1, 0)];
      if (next && next.id !== activeId) selectBlock(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ordered, activeId, selectBlock]);

  const highlightedBlockIds = useMemo(
    () => new Set(coverage.find((c) => c.ac.id === highlightedAcId)?.blockIds ?? []),
    [coverage, highlightedAcId],
  );

  return (
    <div className="bg-surface text-content flex h-screen flex-col">
      <ReportHeader
        report={report}
        contextOpen={contextOpen}
        onToggleContext={() => setContextOpen((open) => !open)}
      />
      {picker}
      {commit && <CommitMessage commit={commit} />}
      <AcBar
        report={report}
        highlightedAcId={highlightedAcId}
        onSelectAc={selectAc}
        onSelectUncovered={selectUncovered}
        scope={commit ? "commit" : "mr"}
      />
      {commit && <MergeNote commit={commit} target={report.mr.targetBranch} />}
      <div className="flex min-h-0 flex-1">
        <aside className="border-border w-72 shrink-0 border-r">
          <Sidebar
            report={report}
            mode={mode}
            onModeChange={onModeChange}
            activeBlockId={activeId}
            highlightedBlockIds={highlightedBlockIds}
            selectedPath={selectedPath}
            onSelectBlock={selectBlock}
            onSelectFile={selectFile}
          />
        </aside>
        <main className="min-w-0 flex-1">
          {file && contents?.path === file.path ? (
            <DiffView
              key={file.path}
              file={file}
              original={contents.original}
              modified={contents.modified}
              blocks={items}
              activeBlockId={activeId}
              reveal={reveal}
              onViewport={onViewport}
              onRevealed={onRevealed}
            />
          ) : (
            <p className="text-content-muted p-6 text-sm">
              {file ? "Loading file…" : "No file selected."}
            </p>
          )}
        </main>
        <aside className="border-border bg-surface-sunken w-80 shrink-0 border-l">
          <NotesColumn
            items={items}
            positions={positions}
            canvasHeight={
              positions && viewport
                ? canvasHeight(positions, heights, viewport.contentHeight)
                : 0
            }
            scrollTop={viewport?.scrollTop ?? 0}
            activeBlockId={activeId}
            onSelect={selectBlock}
            onOpenRef={openRef}
            onHeights={onHeights}
          />
        </aside>
      </div>
    </div>
  );
}

/** Explains what a merge's view shows. */
function MergeNote({ commit, target }: { commit: CommitView; target: string }) {
  let text: string | null = null;
  if (commit.fromTarget) text = `No notes for this commit: it only brings in ${target}.`;
  else if (commit.isMerge && commit.diffAgainst === "auto-merge") {
    text =
      commit.files.length === 0
        ? "This merge changes nothing beyond an automatic merge of its parents."
        : "Only what this merge changed itself, compared with an automatic merge of its parents: conflict resolutions and changes dropped or added in the merge.";
  }
  if (!text) return null;
  return (
    <p className="text-content-muted border-border border-b px-4 py-2 text-xs">{text}</p>
  );
}
