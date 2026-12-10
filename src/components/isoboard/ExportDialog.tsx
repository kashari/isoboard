import { useEffect, useState } from "react";
import { Copy, Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDiagram } from "@/store/diagram";
import {
  exportRegion,
  jpegToPdf,
  rasterize,
  safeScale,
  snapshotCanvas,
  snapshotToPdf,
  type RasterType,
} from "@/lib/export-view";
import { download, fileName, serializeDiagram, EXT } from "@/lib/file-io";

type Format = "png" | "jpeg" | "webp" | "svg" | "pdf" | "isoboard" | "json";
type Backdrop = "canvas" | "white" | "none";
interface Settings {
  format: Format;
  scale: number;
  area: "view" | "diagram";
  background: Backdrop;
  grid: boolean;
  title: boolean;
}
const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: "png", label: "PNG", hint: "Sharp image, transparency optional" },
  { id: "jpeg", label: "JPG", hint: "Small image for chats and email" },
  { id: "webp", label: "WebP", hint: "Small, sharp image for the web" },
  { id: "svg", label: "SVG", hint: "Vector, scales to any size" },
  { id: "pdf", label: "PDF", hint: "One page, ready to print or attach" },
  { id: "isoboard", label: "ISOBOARD", hint: "Editable file — open it again later" },
  { id: "json", label: "JSON", hint: "Raw diagram data" },
];
const RASTER: Partial<Record<Format, RasterType>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
const EXTENSION: Record<Format, string> = {
  png: ".png",
  jpeg: ".jpg",
  webp: ".webp",
  svg: ".svg",
  pdf: ".pdf",
  isoboard: EXT,
  json: ".json",
};
// The whole diagram, sharp, on its canvas colour, without the grid's noise: an image where
// everything is visible and clear.
const DEFAULTS: Settings = {
  format: "png",
  scale: 3,
  area: "diagram",
  background: "canvas",
  grid: false,
  title: false,
};
const KEY = "isoboard-export-v2";
function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    const s = { ...DEFAULTS, ...saved };
    return ["canvas", "white", "none"].includes(s.background) ? s : { ...s, background: "canvas" };
  } catch {
    return DEFAULTS;
  }
}
/** Formats the Excalidraw sheet can be exported to. */
const SHEET_FORMATS = new Set<Format>(["png", "jpeg", "webp", "svg", "pdf", "isoboard"]);
const WHITE = "#ffffff";
const canvasEl = () => document.querySelector<SVGSVGElement>(".diagram-canvas");

/** Export dialog: format, size (1×–4×), area, background, grid and a title header. On the
 * Excalidraw sheet it exports the sheet (Excalidraw's own renderer) instead of the board. */
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const diagram = useDiagram((s) => s.diagram);
  const notify = useDiagram((s) => s.notify);
  const sheet = useDiagram((s) => s.workspace === "excalidraw");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [busy, setBusy] = useState(false);
  const [sheetSize, setSheetSize] = useState<{ width: number; height: number } | null>(null);
  const { scale, area, background, grid, title } = settings;
  const format: Format = sheet && !SHEET_FORMATS.has(settings.format) ? "png" : settings.format;
  const raster = !!RASTER[format] || format === "pdf";
  const isImage = format !== "isoboard" && format !== "json";
  // JPEG and PDF have no transparency.
  const canBeTransparent = format === "png" || format === "webp" || format === "svg";
  const set = (patch: Partial<Settings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  useEffect(() => {
    if (sheet) void import("./SketchBoard").then((m) => setSheetSize(m.sketchSize()));
  }, [sheet]);

  // Output size preview.
  const svg = canvasEl();
  const region = sheet ? null : svg ? exportRegion(svg, area) : null;
  const w = sheet ? (sheetSize?.width ?? 0) : region ? Math.round(region.w * region.unit) : 0,
    h = sheet
      ? (sheetSize?.height ?? 0)
      : region
        ? Math.round(region.h * region.unit) + (title ? 84 : 0)
        : 0;
  const k = raster ? safeScale(w, h, scale) : 1;
  const size = !isImage
    ? "Editable diagram file"
    : format === "svg"
      ? `${w} × ${h} vector`
      : format === "pdf"
        ? `${Math.round(w * 0.75)} × ${Math.round(h * 0.75)} pt page`
        : `${Math.round(w * k)} × ${Math.round(h * k)} px`;

  /** The sheet as an image (or one-page PDF), through Excalidraw's renderer. */
  async function runSheet(name: string, copy: boolean) {
    const { exportSketch } = await import("./SketchBoard");
    const bg = background !== "none" || format === "jpeg" || format === "pdf";
    if (copy) {
      const { blob } = await exportSketch({ format: "png", scale, background: bg });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return;
    }
    if (format === "pdf") {
      const { blob, width, height } = await exportSketch({
        format: "jpeg",
        scale,
        background: true,
      });
      const jpeg = new Uint8Array(await blob.arrayBuffer());
      const k = sheetSize ? width / sheetSize.width : scale;
      download(
        jpegToPdf(jpeg, width, height, (width / k) * 0.75, (height / k) * 0.75),
        name,
        "application/pdf",
      );
      return;
    }
    const f = format as "png" | "jpeg" | "webp" | "svg";
    const { blob } = await exportSketch({ format: f, scale, background: bg });
    download(blob, name, blob.type);
  }

  async function run(copy = false) {
    const canvas = canvasEl();
    if ((!canvas && !sheet) || busy) return;
    setBusy(true);
    const name = fileName(diagram.name, EXTENSION[format]);
    try {
      if (format === "isoboard") download(serializeDiagram(diagram), name, "application/json");
      else if (sheet) {
        await runSheet(name, copy);
        if (copy) {
          notify("Image copied to the clipboard");
          onClose();
          return;
        }
      } else if (!canvas) return;
      else if (format === "json")
        download(JSON.stringify(diagram, null, 2), name, "application/json");
      else {
        const backdrop = background === "none" && !canBeTransparent ? "canvas" : background;
        const blocks = diagram.nodes.filter((n) => n.type !== "zone").length;
        const snap = await snapshotCanvas(canvas, {
          area,
          background: backdrop === "none" ? false : backdrop === "white" ? WHITE : true,
          grid,
          title: title
            ? {
                text: diagram.name,
                subtitle: [
                  `${blocks} block${blocks === 1 ? "" : "s"}`,
                  `${diagram.edges.length} connector${diagram.edges.length === 1 ? "" : "s"}`,
                  new Date().toLocaleDateString(undefined, { dateStyle: "medium" }),
                ].join("  ·  "),
              }
            : null,
        });
        if (copy) {
          const { blob } = await rasterize(snap, scale, "image/png");
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          notify("Image copied to the clipboard");
          onClose();
          return;
        }
        if (format === "svg") download(snap.svg, name, "image/svg+xml");
        else if (format === "pdf")
          download(await snapshotToPdf(snap, scale), name, "application/pdf");
        else download((await rasterize(snap, scale, RASTER[format])).blob, name, RASTER[format]!);
      }
      notify(`Exported ${name}`);
      onClose();
    } catch (err) {
      notify(
        copy
          ? "Copying images isn't allowed here — try Download."
          : err instanceof Error && /empty/.test(err.message)
            ? err.message
            : "Export failed — please try again.",
        true,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-shade" onClick={onClose}>
      <div
        className="export-dialog panel"
        role="dialog"
        aria-modal="true"
        aria-label="Export"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="export-head">
          <h2>{sheet ? "Export the sheet" : "Export"}</h2>
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
        <div className="export-field">
          <span>Format</span>
          <div className="export-formats" role="radiogroup" aria-label="Format">
            {FORMATS.filter((f) => !sheet || SHEET_FORMATS.has(f.id)).map((f) => (
              <button
                key={f.id}
                role="radio"
                aria-checked={format === f.id}
                title={f.hint}
                onClick={() => set({ format: f.id })}
              >
                {f.label}
              </button>
            ))}
          </div>
          <small>{FORMATS.find((f) => f.id === format)?.hint}</small>
        </div>
        {isImage && (
          <>
            {!sheet && (
              <div className="export-field">
                <span>Area</span>
                <div className="export-seg" role="radiogroup" aria-label="Area">
                  {(
                    [
                      ["view", "Current view"],
                      ["diagram", "Whole diagram"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      role="radio"
                      aria-checked={area === id}
                      onClick={() => set({ area: id })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {raster && (
              <div className="export-field">
                <span>Size</span>
                <div className="export-seg" role="radiogroup" aria-label="Size">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      role="radio"
                      aria-checked={scale === n}
                      onClick={() => set({ scale: n })}
                    >
                      {n}×
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="export-field">
              <span>Background</span>
              <div className="export-seg" role="radiogroup" aria-label="Background">
                {(
                  [
                    ["canvas", "Canvas"],
                    ["white", "White"],
                    ["none", "Transparent"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    role="radio"
                    aria-checked={background === id}
                    disabled={id === "none" && !canBeTransparent}
                    title={
                      id === "none" && !canBeTransparent
                        ? `${format.toUpperCase()} has no transparency`
                        : undefined
                    }
                    onClick={() => set({ background: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {!sheet && (
              <>
                <label className={`export-check ${background === "none" ? "disabled" : ""}`}>
                  <input
                    type="checkbox"
                    checked={grid && background !== "none"}
                    disabled={background === "none"}
                    onChange={(e) => set({ grid: e.target.checked })}
                  />
                  Isometric grid
                  <small>off gives the cleanest picture</small>
                </label>
                <label className="export-check">
                  <input
                    type="checkbox"
                    checked={title}
                    onChange={(e) => set({ title: e.target.checked })}
                  />
                  Title header
                  <small>the diagram's name and a summary line on top</small>
                </label>
              </>
            )}
          </>
        )}
        <div className="export-foot">
          <span className="export-size">{size}</span>
          {isImage && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void run(true)}
              title="Copy as PNG"
            >
              <Copy />
              Copy
            </Button>
          )}
          <Button disabled={busy} onClick={() => void run()}>
            <Download />
            {busy ? "Exporting…" : "Download"}
          </Button>
        </div>
      </div>
    </div>
  );
}
