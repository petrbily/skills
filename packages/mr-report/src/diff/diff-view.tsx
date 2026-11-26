import { type ReactNode, useEffect, useRef, useState } from "react";

import type { Block, BlockRange, FileEntry } from "../report/schema";
import { isDarkPage, watchDarkClass } from "./dark-class";
import { monaco } from "./monaco";

export type Reveal =
  | { blockId: string; nonce: number }
  | { side: "old" | "new"; line: number; nonce: number };

export type Viewport = {
  scrollTop: number;
  viewportHeight: number;
  /** Content-space top of each block's range in this file. */
  anchorTops: Map<string, number>;
  /** Full scrollable height of the diff's content. */
  contentHeight: number;
};

export type DiffViewProps = {
  file: FileEntry;
  original: string | null;
  modified: string | null;
  blocks: { block: Block; range: BlockRange }[];
  activeBlockId: string | null;
  reveal: Reveal | null;
  onViewport: (viewport: Viewport) => void;
  /** Called with the scroll position after every scroll this view makes itself. */
  onRevealed: (scrollTop: number) => void;
};

function Placeholder({ children }: { children: ReactNode }) {
  return (
    <div className="text-content-muted flex h-full items-center justify-center gap-3 text-sm">
      {children}
    </div>
  );
}

/**
 * Side-by-side Monaco diff of one whole file, with every block's lines marked,
 * the active block emphasised, and changes no note covers flagged. Mount it
 * with `key={file.path}`: one editor per file.
 */
export function DiffView(props: DiffViewProps) {
  const [showGenerated, setShowGenerated] = useState(false);
  if (props.file.kind === "binary")
    return <Placeholder>Binary file, no diff</Placeholder>;
  if (props.file.kind === "generated" && !showGenerated) {
    return (
      <Placeholder>
        <span>Generated file</span>
        <button
          type="button"
          onClick={() => setShowGenerated(true)}
          className="rounded-control border-border hover:bg-surface-sunken border px-2 py-0.5 text-xs"
        >
          Show diff
        </button>
      </Placeholder>
    );
  }
  return <MonacoDiff {...props} />;
}

type Decoration = monaco.editor.IModelDeltaDecoration;

function lineDecoration(
  start: number,
  end: number,
  options: monaco.editor.IModelDecorationOptions,
): Decoration {
  return {
    range: new monaco.Range(start, 1, end, 1),
    options: { isWholeLine: true, ...options },
  };
}

function decorations(props: DiffViewProps, side: "old" | "new"): Decoration[] {
  const result: Decoration[] = [];
  for (const { block } of props.blocks) {
    const active = block.id === props.activeBlockId;
    for (const range of block.ranges) {
      const lines = range.path === props.file.path ? range[side] : undefined;
      if (!lines) continue;
      result.push(
        lineDecoration(lines.start, lines.end, {
          className: active ? "mr-block-active" : "mr-block",
        }),
      );
    }
  }
  for (const span of props.file.uncovered) {
    if (span.side !== side) continue;
    result.push(
      lineDecoration(span.start, span.end, {
        className: "mr-uncovered",
        glyphMarginClassName: "mr-uncovered-glyph",
        hoverMessage: { value: "No note covers this change" },
        glyphMarginHoverMessage: { value: "No note covers this change" },
      }),
    );
  }
  return result;
}

function MonacoDiff(props: DiffViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneDiffEditor | null>(null);
  const oldDecorations = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const newDecorations = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  // Editor event handlers are registered once; they read the latest props here.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  const { file, original, modified } = props;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const editor = monaco.editor.createDiffEditor(el, {
      readOnly: true,
      originalEditable: false,
      renderSideBySide: true,
      // Keep both sides even in the narrow middle column.
      useInlineViewWhenSpaceIsLimited: false,
      // These gutter affordances are codicon glyphs (font not bundled with the
      // core API) and edit actions a read-only review has no use for.
      renderIndicators: false,
      renderMarginRevertIcon: false,
      renderGutterMenu: false,
      automaticLayout: true,
      glyphMargin: true,
      renderOverviewRuler: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      theme: isDarkPage() ? "vs-dark" : "vs",
    });
    const oldModel = monaco.editor.createModel(
      original ?? "",
      undefined,
      monaco.Uri.file(`/old/${file.oldPath ?? file.path}`),
    );
    const newModel = monaco.editor.createModel(
      modified ?? "",
      undefined,
      monaco.Uri.file(`/new/${file.path}`),
    );
    editor.setModel({ original: oldModel, modified: newModel });
    editorRef.current = editor;
    oldDecorations.current = editor.getOriginalEditor().createDecorationsCollection();
    newDecorations.current = editor.getModifiedEditor().createDecorationsCollection();

    const left = editor.getOriginalEditor();
    const right = editor.getModifiedEditor();
    const report = () => {
      const { blocks, onViewport } = latest.current;
      const anchorTops = new Map<string, number>();
      for (const { block, range } of blocks) {
        anchorTops.set(
          block.id,
          range.new
            ? right.getTopForLineNumber(range.new.start)
            : range.old
              ? left.getTopForLineNumber(range.old.start)
              : 0,
        );
      }
      onViewport({
        scrollTop: right.getScrollTop(),
        viewportHeight: right.getLayoutInfo().height,
        anchorTops,
        contentHeight: right.getContentHeight(),
      });
    };

    // The diff (and the padding that aligns both sides) arrives asynchronously;
    // re-apply the first reveal once it does.
    let firstDiff = true;
    const subscriptions = [
      right.onDidScrollChange(report),
      right.onDidLayoutChange(report),
      editor.onDidUpdateDiff(() => {
        if (firstDiff) {
          firstDiff = false;
          applyReveal(editor, latest.current);
        }
        report();
      }),
    ];
    // Follow the page's theme, whatever set it (switch, system or sun).
    const stopTheme = watchDarkClass((dark) =>
      monaco.editor.setTheme(dark ? "vs-dark" : "vs"),
    );

    return () => {
      stopTheme();
      subscriptions.forEach((s) => s.dispose());
      editor.dispose();
      oldModel.dispose();
      newModel.dispose();
      editorRef.current = null;
    };
  }, [file, original, modified]);

  useEffect(() => {
    oldDecorations.current?.set(decorations(props, "old"));
    newDecorations.current?.set(decorations(props, "new"));
  }, [props]);

  const revealNonce = props.reveal?.nonce;
  useEffect(() => {
    if (editorRef.current) applyReveal(editorRef.current, latest.current);
  }, [revealNonce]);

  return <div ref={host} className="h-full w-full" data-testid="diff-view" />;
}

function applyReveal(editor: monaco.editor.IStandaloneDiffEditor, props: DiffViewProps) {
  const { reveal } = props;
  if (!reveal) return;
  const left = editor.getOriginalEditor();
  const right = editor.getModifiedEditor();
  if ("blockId" in reveal) {
    const range = props.blocks.find(({ block }) => block.id === reveal.blockId)?.range;
    if (range?.new) right.revealLineNearTop(range.new.start);
    else if (range?.old) left.revealLineNearTop(range.old.start);
  } else {
    (reveal.side === "new" ? right : left).revealLineNearTop(reveal.line);
  }
  // Tell the page where this programmatic scroll landed, so it is not mistaken
  // for the reader scrolling away from the block they picked.
  props.onRevealed(right.getScrollTop());
}
