import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Canvas } from "./Canvas";
import { Palette } from "./Palette";
import { Inspector } from "./Inspector";
import { Topbar } from "./Topbar";
import { toggleFullscreen } from "@/lib/fullscreen";
import { Projects } from "./Projects";
import { CommandPalette } from "./CommandPalette";
import { Presenter } from "./Presenter";
import { ExportDialog } from "./ExportDialog";
import { Notice } from "./Notice";
import { saveDiagram, openDiagram, openFromLink } from "./file-actions";
import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useShallow } from "zustand/react/shallow";
import { useDiagram, newId } from "@/store/diagram";
import type { Node, Edge } from "@/types/diagram";
// Excalidraw is large and browser-only: load it the first time the sheet opens.
const SketchBoard = lazy(() => import("./SketchBoard"));
export function Editor() {
  const [projects, setProjects] = useState(false);
  const [command, setCommand] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [ready, setReady] = useState(false);
  // Layout: the palette can be hidden ([), focus mode (F) leaves only the canvas.
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [focus, setFocus] = useState(false);
  const clipboard = useRef<{ nodes: Node[]; edges: Edge[] } | null>(null);
  const spaceStart = useRef(0);
  const togglePaletteRef = useRef(() => {});
  // Only what this component draws: subscribing to the whole store re-rendered the board
  // (Canvas is a child) on every notice, save and sheet edit.
  const { selection, selectedEdge, selectedNote, presentation, workspace } = useDiagram(
    useShallow((s) => ({
      selection: s.selection,
      selectedEdge: s.selectedEdge,
      selectedNote: s.selectedNote,
      presentation: s.presentation,
      workspace: s.workspace,
    })),
  );
  const sketching = workspace === "excalidraw";
  const hasSelection = selection.length > 0 || selectedEdge !== null || selectedNote !== null;
  useEffect(() => {
    useDiagram.getState().hydrate();
    // A #spec=… or #diagram=… link opens its diagram, now or whenever the hash changes.
    void openFromLink();
    const onHash = () => void openFromLink();
    window.addEventListener("hashchange", onHash);
    try {
      setPaletteOpen(localStorage.getItem("isoboard-palette") !== "hidden");
    } catch {
      /* storage unavailable */
    }
    setReady(true);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  togglePaletteRef.current = () => togglePalette();
  const togglePalette = () =>
    setPaletteOpen((open) => {
      try {
        localStorage.setItem("isoboard-palette", open ? "hidden" : "shown");
      } catch {
        /* storage unavailable */
      }
      return !open;
    });
  useEffect(() => {
    if (!ready) return;
    // Autosave a moment after edits settle; sheet scenes (images included) wait a little longer.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useDiagram.subscribe((s, prev) => {
      if (s.diagram === prev.diagram) return;
      clearTimeout(timer);
      const sheetOnly =
        s.diagram.sketch !== prev.diagram.sketch && s.diagram.nodes === prev.diagram.nodes;
      timer = setTimeout(() => useDiagram.getState().save(), sheetOnly ? 1500 : 500);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [ready]);
  useEffect(() => {
    // A file dropped anywhere (palette, inspector, top bar) opens instead of the browser
    // navigating away to it; the canvas handles its own drops first.
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const dragover = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      const file = e.dataTransfer?.files[0];
      if (file) void openDiagram(file);
    };
    window.addEventListener("dragover", dragover);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", dragover);
      window.removeEventListener("drop", drop);
    };
  }, []);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      const sheet = useDiagram.getState().workspace === "excalidraw";
      // File shortcuts work everywhere, even while typing in a field.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !useDiagram.getState().presentation) {
        const k = e.key.toLowerCase();
        if (k === "s") {
          e.preventDefault();
          void saveDiagram(e.shiftKey);
          return;
        }
        // On the sheet Ctrl O is Excalidraw's own "open a drawing".
        if (k === "o" && !sheet) {
          e.preventDefault();
          void openDiagram();
          return;
        }
        if (k === "e") {
          e.preventDefault();
          setExporting(true);
          return;
        }
      }
      // Everything else on the Excalidraw sheet is Excalidraw's.
      if (sheet) return;
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      )
        return;
      const s = useDiagram.getState();
      if (s.presentation) return; // the Presenter owns the keyboard
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommand((v) => !v);
        return;
      }
      if (e.key === "Escape") {
        setCommand(false);
        setProjects(false);
        setExporting(false);
        setFocus(false);
        s.select([]);
      }
      if (!ctrl && !e.altKey && e.key === "[") {
        e.preventDefault();
        togglePaletteRef.current();
      }
      if (!ctrl && !e.altKey && (e.key === "p" || e.key === "P")) {
        e.preventDefault();
        s.present();
        return;
      }
      if (!ctrl && !e.altKey && e.shiftKey && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (!ctrl && !e.altKey && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        setFocus((v) => !v);
      }
      if (ctrl && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      }
      if (ctrl && e.key.toLowerCase() === "d") {
        e.preventDefault();
        s.duplicate();
      }
      if (ctrl && e.key.toLowerCase() === "c") {
        e.preventDefault();
        clipboard.current = {
          nodes: s.diagram.nodes.filter((n) => s.selection.includes(n.id)),
          edges: s.diagram.edges.filter(
            (edge) => s.selection.includes(edge.from) && s.selection.includes(edge.to),
          ),
        };
      }
      if (ctrl && e.key.toLowerCase() === "v" && clipboard.current) {
        e.preventDefault();
        const copied = clipboard.current;
        const map = new Map(copied.nodes.map((n) => [n.id, newId()]));
        const nodes = copied.nodes.map((n) => ({
          ...structuredClone(n),
          id: map.get(n.id) ?? n.id,
          gx: n.gx + 2,
          gy: n.gy + 2,
        }));
        const edges = copied.edges.map((edge) => ({
          ...edge,
          id: newId(),
          from: map.get(edge.from) ?? edge.from,
          to: map.get(edge.to) ?? edge.to,
        }));
        s.commit((d) => ({ ...d, nodes: [...d.nodes, ...nodes], edges: [...d.edges, ...edges] }));
        s.select(nodes.map((n) => n.id));
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (s.selection.length || s.selectedEdge || s.selectedNote) s.remove();
      }
      const delta: Record<string, [number, number]> = {
        ArrowRight: [1, 0],
        ArrowLeft: [-1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const movement = delta[e.key];
      if (movement && s.selection.length) {
        e.preventDefault();
        const [x, y] = movement;
        s.commit((d) => ({
          ...d,
          nodes: d.nodes.map((n) =>
            s.selection.includes(n.id) ? { ...n, gx: n.gx + x, gy: n.gy + y } : n,
          ),
        }));
      }
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        spaceStart.current = performance.now();
      }
      if (e.key === "/") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('[aria-label="Search components"]')?.focus();
      }
    };
    const keyup = (e: KeyboardEvent) => {
      const s = useDiagram.getState();
      if (s.presentation || s.workspace === "excalidraw") return;
      if (e.code === "Space" && spaceStart.current) {
        if (performance.now() - spaceStart.current < 250)
          useDiagram.setState((s) => ({ playing: !s.playing }));
        spaceStart.current = 0;
      }
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
    };
  }, []);
  return (
    <div
      className={`isoboard-app ${presentation ? "is-presenting" : ""} ${sketching ? "is-sketching" : ""}`}
    >
      <Topbar
        onProjects={() => {
          useDiagram.getState().save();
          setProjects(true);
        }}
        onExport={() => setExporting(true)}
      />
      <div
        className={[
          "editor-layout",
          !paletteOpen || focus ? "no-palette" : "",
          !hasSelection || focus ? "no-inspector" : "",
          focus ? "focus-mode" : "",
          // The board stays mounted under the sheet, so "Insert isometric board" can snapshot it.
          sketching ? "workspace-hidden" : "",
        ].join(" ")}
        aria-hidden={sketching || undefined}
      >
        <Palette onHide={togglePalette} />
        {ready ? <Canvas /> : <main className="canvas-area" />}
        <Inspector />
        {!paletteOpen && !focus && !presentation && !sketching && (
          <Button
            variant="outline"
            className="palette-reopen"
            title="Show components ( [ )"
            onClick={togglePalette}
          >
            <PanelLeft />
            Components
          </Button>
        )}
      </div>
      {ready && sketching && (
        <Suspense fallback={<div className="sketch-board sketch-loading">Opening the sheet…</div>}>
          <SketchBoard />
        </Suspense>
      )}
      {presentation && !sketching && <Presenter />}
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      <Notice />
      {projects && <Projects onClose={() => setProjects(false)} />}{" "}
      {command && (
        <CommandPalette onClose={() => setCommand(false)} onProjects={() => setProjects(true)} />
      )}
    </div>
  );
}
