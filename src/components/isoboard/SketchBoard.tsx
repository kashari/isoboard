/**
 * The Excalidraw sheet: a free-hand whiteboard that lives next to the isometric board in every
 * project (`diagram.sketch`). Loaded lazily (Excalidraw is big and browser-only), so the board
 * never pays for it until the sheet is opened.
 *
 * Extras over plain Excalidraw: the Isoboard shape library (lib/sketch-library), a menu item that
 * drops the isometric board onto the sheet as a picture, and `exportSketch` for the export
 * dialog.
 */
import { useEffect, useMemo, useRef } from "react";
import {
  CaptureUpdateAction,
  Excalidraw,
  MainMenu,
  WelcomeScreen,
  convertToExcalidrawElements,
  exportToBlob,
  exportToSvg,
  getSceneVersion,
} from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  LibraryItems,
} from "@excalidraw/excalidraw/types";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import "@excalidraw/excalidraw/index.css";
import { Boxes, ImagePlus } from "lucide-react";
import { useDiagram } from "@/store/diagram";
import { LIBRARY, LIBRARY_GROUPS, toSkeletons } from "@/lib/sketch-library";
import { rasterize, snapshotCanvas } from "@/lib/export-view";
import type { SketchScene } from "@/types/diagram";

// Excalidraw's hand-drawn fonts are served with the app (public/excalidraw/fonts) instead of
// coming from a CDN, so text shows in the real font straight away, offline too. Anything not
// copied there (the large CJK set) still falls back to the CDN.
if (typeof window !== "undefined") {
  (window as { EXCALIDRAW_ASSET_PATH?: string[] }).EXCALIDRAW_ASSET_PATH = [
    new URL(`${import.meta.env.BASE_URL}excalidraw/`, window.location.href).href,
  ];
}

/** Virgil: the original Excalidraw hand-writing. */
const HAND_FONT = 1;

/** The sheet on screen, for the export dialog and the menu actions. */
let api: ExcalidrawImperativeAPI | null = null;

const LIBRARY_KEY = "isoboard-sketch-library";
const BACKGROUND = "#ffffff";

/** The built-in shapes as Excalidraw library items, grouped by kind (Architecture first). */
function builtInLibrary(): LibraryItems {
  const now = Date.UTC(2026, 0, 1);
  return LIBRARY_GROUPS.flatMap((group) => LIBRARY.filter((s) => s.group === group)).map(
    (shape, i) => {
      const id = `isoboard-${shape.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      const elements = convertToExcalidrawElements(
        toSkeletons(shape, `${id}-group`) as unknown as ExcalidrawElementSkeleton[],
        { regenerateIds: true },
      );
      // Newest first in Excalidraw's panel: count down so the catalogue keeps its order.
      return { id, status: "published", name: shape.name, created: now - i, elements };
    },
  );
}

/** The user's own library items (anything they added), then the built-in shapes. */
function loadLibrary(): LibraryItems {
  const builtIn = builtInLibrary();
  try {
    const own = JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? "[]") as LibraryItems;
    const ids = new Set(builtIn.map((item) => item.id));
    return [...own.filter((item) => !ids.has(item.id)), ...builtIn];
  } catch {
    return builtIn;
  }
}

/** Only what the scene uses: live elements and the images they show. */
function sceneOf(
  elements: readonly { isDeleted?: boolean; type: string; fileId?: string | null }[],
  appState: Pick<AppState, "viewBackgroundColor">,
  files: BinaryFiles,
): SketchScene {
  const live = elements.filter((e) => !e.isDeleted);
  const used = new Set(live.map((e) => (e.type === "image" ? e.fileId : null)).filter(Boolean));
  const kept = Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id)));
  return {
    elements: live,
    ...(Object.keys(kept).length ? { files: kept } : {}),
    ...(appState.viewBackgroundColor !== BACKGROUND
      ? { background: appState.viewBackgroundColor }
      : {}),
  };
}

/** Puts the isometric board on the sheet as a sharp picture, in the middle of the view. */
async function insertBoard() {
  const sheet = api;
  const canvas = document.querySelector<SVGSVGElement>(".diagram-canvas");
  const { diagram, notify } = useDiagram.getState();
  if (!sheet || !canvas) return;
  if (!diagram.nodes.length) {
    notify("The isometric board is empty: add some blocks first", true);
    return;
  }
  const snapshot = await snapshotCanvas(canvas, { area: "diagram", background: false });
  const { blob } = await rasterize(snapshot, 2);
  const dataURL = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const fileId = `isoboard-${Date.now().toString(36)}` as BinaryFileData["id"];
  sheet.addFiles([
    {
      id: fileId,
      dataURL: dataURL as BinaryFileData["dataURL"],
      mimeType: "image/png",
      created: Date.now(),
    },
  ]);
  const { scrollX, scrollY, zoom, width, height } = sheet.getAppState();
  // Fit inside 80% of the view, never larger than the picture itself.
  const fit = Math.min(
    1,
    (width * 0.8) / zoom.value / snapshot.width,
    (height * 0.8) / zoom.value / snapshot.height,
  );
  const w = snapshot.width * fit,
    h = snapshot.height * fit;
  const cx = -scrollX + width / 2 / zoom.value,
    cy = -scrollY + height / 2 / zoom.value;
  const [image] = convertToExcalidrawElements([
    { type: "image", x: cx - w / 2, y: cy - h / 2, width: w, height: h, fileId },
  ]);
  sheet.updateScene({
    elements: [...sheet.getSceneElements(), image!],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  notify(`Added “${diagram.name}” to the sheet`);
}

export type SketchFormat = "png" | "jpeg" | "webp" | "svg";
/** The whole sheet as an image (Excalidraw's own renderer, so it matches the screen). */
export async function exportSketch({
  format,
  scale,
  background,
  padding = 32,
}: {
  format: SketchFormat;
  scale: number;
  background: boolean;
  padding?: number;
}): Promise<{ blob: Blob; width: number; height: number }> {
  if (!api) throw new Error("The sheet isn't open");
  const elements = api.getSceneElements();
  if (!elements.length) throw new Error("The sheet is empty: draw something first");
  const appState = {
    ...api.getAppState(),
    exportBackground: background || format === "jpeg",
    exportWithDarkMode: false,
    exportEmbedScene: false,
  };
  const files = api.getFiles();
  if (format === "svg") {
    const svg = await exportToSvg({ elements, appState, files, exportPadding: padding });
    const width = Number(svg.getAttribute("width")) || 0,
      height = Number(svg.getAttribute("height")) || 0;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    return { blob, width, height };
  }
  let size = { width: 0, height: 0 };
  const blob = await exportToBlob({
    elements,
    appState,
    files,
    exportPadding: padding,
    mimeType: `image/${format}`,
    quality: 0.95,
    getDimensions: (w: number, h: number) => {
      // Stay inside what browsers can allocate for one canvas.
      const k = Math.min(
        scale,
        16384 / Math.max(w, h, 1),
        Math.sqrt(120_000_000 / Math.max(w * h, 1)),
      );
      size = { width: Math.round(w * k), height: Math.round(h * k) };
      return { ...size, scale: k };
    },
  });
  return { blob, ...size };
}

/** Size of the sheet's content at 1×, for the export dialog. */
export function sketchSize(padding = 32) {
  const elements = api?.getSceneElements() ?? [];
  if (!elements.length) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const e of elements) {
    x0 = Math.min(x0, e.x, e.x + e.width);
    y0 = Math.min(y0, e.y, e.y + e.height);
    x1 = Math.max(x1, e.x, e.x + e.width);
    y1 = Math.max(y1, e.y, e.y + e.height);
  }
  return { width: Math.round(x1 - x0 + padding * 2), height: Math.round(y1 - y0 + padding * 2) };
}

export default function SketchBoard() {
  const diagramId = useDiagram((s) => s.diagram.id);
  // The scene is read once per project: afterwards Excalidraw owns it and reports changes.
  const initial = useMemo(() => {
    const sketch = useDiagram.getState().diagram.sketch;
    const empty = !sketch?.elements.length;
    return {
      elements: (sketch?.elements ?? []) as never[],
      files: (sketch?.files ?? {}) as BinaryFiles,
      libraryItems: loadLibrary(),
      scrollToContent: true,
      appState: {
        viewBackgroundColor: sketch?.background ?? BACKGROUND,
        currentItemFontFamily: HAND_FONT,
        currentItemRoughness: 1,
        // A new sheet opens with the shapes on show.
        ...(empty ? { openSidebar: { name: "default", tab: "library" } } : {}),
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramId]);
  const version = useRef(-1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      api = null;
    },
    [],
  );
  return (
    <div className="sketch-board">
      <Excalidraw
        key={diagramId}
        initialData={initial as never}
        excalidrawAPI={(a) => {
          api = a;
        }}
        theme="light"
        name={useDiagram.getState().diagram.name}
        UIOptions={{ canvasActions: { toggleTheme: false, saveToActiveFile: false } }}
        onChange={(elements, appState, files) => {
          // onChange fires on every pointer move: store only real edits, a moment later.
          const v = getSceneVersion(elements) + Object.keys(files).length;
          if (v === version.current) return;
          const first = version.current === -1;
          version.current = v;
          if (first) return;
          clearTimeout(timer.current);
          timer.current = setTimeout(
            () => useDiagram.getState().setSketch(sceneOf(elements, appState, files)),
            300,
          );
        }}
        onLibraryChange={(items) => {
          const own = items.filter((item) => !item.id.startsWith("isoboard-"));
          try {
            localStorage.setItem(LIBRARY_KEY, JSON.stringify(own));
          } catch {
            /* storage full: the library still works for this visit */
          }
        }}
      >
        <MainMenu>
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.Item icon={<ImagePlus size={16} />} onSelect={() => void insertBoard()}>
            Insert isometric board
          </MainMenu.Item>
          <MainMenu.Item
            icon={<Boxes size={16} />}
            onSelect={() => api?.toggleSidebar({ name: "default", tab: "library", force: true })}
          >
            Isoboard shapes
          </MainMenu.Item>
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
        <WelcomeScreen>
          <WelcomeScreen.Center>
            <WelcomeScreen.Center.Heading>
              Sketch freely. Architecture shapes are in the library on the right.
            </WelcomeScreen.Center.Heading>
            <WelcomeScreen.Center.Menu>
              <WelcomeScreen.Center.MenuItem
                icon={<ImagePlus size={16} />}
                onSelect={() => void insertBoard()}
              >
                Insert the isometric board
              </WelcomeScreen.Center.MenuItem>
              <WelcomeScreen.Center.MenuItemHelp />
            </WelcomeScreen.Center.Menu>
          </WelcomeScreen.Center>
          <WelcomeScreen.Hints.ToolbarHint />
          <WelcomeScreen.Hints.HelpHint />
          <WelcomeScreen.Hints.MenuHint />
        </WelcomeScreen>
      </Excalidraw>
    </div>
  );
}
