import * as monaco from "monaco-editor/editor/editor.api";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
// Syntax highlighting only (Monarch tokenizers). The full "monaco-editor" entry
// would also start TypeScript/CSS/HTML/JSON language services, which a
// read-only diff does not need.
import "monaco-editor/basic-languages/monaco.contribution";

// Bundled by Vite from the local package: nothing is loaded from a CDN. The
// plain editor worker computes the diff.
self.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

export { monaco };
