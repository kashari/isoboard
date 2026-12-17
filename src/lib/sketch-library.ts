/**
 * Extra shapes for the Excalidraw sheet: architecture blocks (server, database, queue, cloud…),
 * flowchart symbols, state-machine pieces and isometric solids, drawn from Excalidraw's own
 * primitives so they stay editable, recolourable and hand-drawn like everything else there.
 *
 * Pure data: each shape is a list of element *skeletons* (Excalidraw's
 * `convertToExcalidrawElements` input), laid out in a local box starting at (0, 0).
 * `SketchBoard` converts them and groups each shape so it moves as one.
 */

export type Pt = [number, number];
/** The subset of Excalidraw's element skeleton these shapes use. */
export type Skel =
  | ({
      type: "rectangle" | "ellipse" | "diamond";
      x: number;
      y: number;
      width: number;
      height: number;
      rounded?: boolean;
    } & Paint)
  | ({ type: "line"; x: number; y: number; points: Pt[]; smooth?: boolean } & Paint)
  | ({ type: "arrow"; x: number; y: number; points: Pt[] } & Paint)
  | ({
      type: "text";
      x: number;
      y: number;
      text: string;
      fontSize?: number;
      align?: "left" | "center";
    } & Paint);
interface Paint {
  stroke?: string;
  fill?: string;
  dashed?: boolean;
  /** Excalidraw stroke width: 1 thin, 2 bold (default), 4 extra bold. */
  strokeWidth?: number;
}
export interface LibraryShape {
  /** Shown under the shape in Excalidraw's library panel. */
  name: string;
  group: "Architecture" | "Cloud & infra" | "Flowchart" | "State & UML" | "Isometric";
  elements: Skel[];
}

/** Excalidraw's open-color pastels, so shapes match the colours in its own picker. */
export const FILL = {
  blue: "#a5d8ff",
  green: "#b2f2bb",
  yellow: "#ffec99",
  red: "#ffc9c9",
  violet: "#d0bfff",
  orange: "#ffd8a8",
  cyan: "#99e9f2",
  gray: "#e9ecef",
  white: "#ffffff",
} as const;
export const INK = "#1e1e1e";

// ── Small helpers ────────────────────────────────────────────────────────────────────────────
const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  p: Paint & { rounded?: boolean } = {},
): Skel => ({
  type: "rectangle",
  x,
  y,
  width,
  height,
  rounded: true,
  ...p,
});
const ellipse = (x: number, y: number, width: number, height: number, p: Paint = {}): Skel => ({
  type: "ellipse",
  x,
  y,
  width,
  height,
  ...p,
});
/** A polyline in absolute local coordinates (converted to Excalidraw's origin + offsets). */
const poly = (pts: Pt[], p: Paint & { smooth?: boolean } = {}): Skel => {
  const [x, y] = pts[0]!;
  return { type: "line", x, y, points: pts.map(([px, py]) => [px - x, py - y] as Pt), ...p };
};
/** A closed, fillable outline: Excalidraw fills a line whose last point meets its first. */
const shape = (pts: Pt[], p: Paint & { smooth?: boolean } = {}): Skel => poly([...pts, pts[0]!], p);
const arrow = (from: Pt, to: Pt, p: Paint = {}): Skel => ({
  type: "arrow",
  x: from[0],
  y: from[1],
  points: [
    [0, 0],
    [to[0] - from[0], to[1] - from[1]],
  ],
  ...p,
});
const text = (
  x: number,
  y: number,
  t: string,
  p: Paint & { fontSize?: number; align?: "left" | "center" } = {},
): Skel => ({
  type: "text",
  x,
  y,
  text: t,
  ...p,
});
/** Points along an elliptical arc (angles in degrees, 0 = +x, clockwise on screen). */
function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  n = 14,
): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [round(cx + rx * Math.cos(a)), round(cy + ry * Math.sin(a))] as Pt;
  });
}
function regular(cx: number, cy: number, r: number, sides: number, start = -90): Pt[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = ((start + (360 * i) / sides) * Math.PI) / 180;
    return [round(cx + r * Math.cos(a)), round(cy + r * Math.sin(a))] as Pt;
  });
}
const round = (v: number) => Math.round(v * 10) / 10;
/** A caption centred under a shape `w` wide whose body ends at `y`. */
const caption = (w: number, y: number, t: string) =>
  text(w / 2, y + 10, t, { fontSize: 16, align: "center" });

/** A cylinder (database, bucket) `w` × `h` with a `lip`-high elliptical top. */
function cylinder(
  x: number,
  y: number,
  w: number,
  h: number,
  lip: number,
  fill: string,
  rings = 0,
): Skel[] {
  const rx = w / 2,
    ry = lip / 2,
    cx = x + rx;
  const body = shape([[x, y + ry], ...arc(cx, y + h - ry, rx, ry, 180, 0), [x + w, y + ry]], {
    fill,
  });
  const out: Skel[] = [body];
  for (let k = 1; k <= rings; k++) {
    const ry2 = y + ry + ((h - lip) * k) / (rings + 1);
    out.push(poly(arc(cx, ry2, rx, ry, 180, 0)));
  }
  out.push(ellipse(x, y, w, lip, { fill }));
  return out;
}

// ── The shapes ───────────────────────────────────────────────────────────────────────────────
export const LIBRARY: LibraryShape[] = [
  // Architecture
  {
    name: "Server",
    group: "Architecture",
    elements: [
      rect(0, 0, 110, 130, { fill: FILL.gray }),
      ...[14, 52, 90].flatMap((y) => [
        rect(12, y, 86, 28, { fill: FILL.white }),
        ellipse(20, y + 9, 10, 10, { fill: FILL.green }),
        poly([
          [40, y + 14],
          [86, y + 14],
        ]),
      ]),
      caption(110, 130, "Server"),
    ],
  },
  {
    name: "Database",
    group: "Architecture",
    elements: [...cylinder(0, 0, 110, 130, 34, FILL.blue, 2), caption(110, 130, "Database")],
  },
  {
    name: "Cache",
    group: "Architecture",
    elements: [
      ...cylinder(0, 0, 110, 80, 30, FILL.red, 0),
      shape(
        [
          [62, 30],
          [42, 56],
          [56, 56],
          [48, 76],
          [70, 48],
          [56, 48],
        ],
        { fill: FILL.yellow },
      ),
      caption(110, 80, "Cache"),
    ],
  },
  {
    name: "Queue",
    group: "Architecture",
    elements: [
      rect(0, 0, 170, 56, { fill: FILL.orange }),
      ...[42, 84, 126].map((x) =>
        poly([
          [x, 8],
          [x, 48],
        ]),
      ),
      arrow([-50, 28], [-6, 28]),
      arrow([176, 28], [220, 28]),
      caption(170, 56, "Queue"),
    ],
  },
  {
    name: "Topic (pub/sub)",
    group: "Architecture",
    elements: [
      ellipse(30, 20, 60, 60, { fill: FILL.violet }),
      ...(
        [
          [60, -20],
          [130, 50],
          [60, 120],
        ] as Pt[]
      ).map((to) => arrow([60 + (to[0] - 60) * 0.32, 50 + (to[1] - 50) * 0.32], to)),
      text(60, 40, "topic", { fontSize: 16, align: "center" }),
    ],
  },
  {
    name: "Load balancer",
    group: "Architecture",
    elements: [
      ellipse(0, 0, 100, 100, { fill: FILL.green }),
      arrow([22, 50], [80, 50]),
      arrow([30, 50], [76, 24]),
      arrow([30, 50], [76, 76]),
      caption(100, 100, "Load balancer"),
    ],
  },
  {
    name: "API gateway",
    group: "Architecture",
    elements: [
      shape(regular(60, 55, 60, 6, 0), { fill: FILL.violet }),
      text(60, 42, "API", { fontSize: 24, align: "center" }),
      caption(120, 110, "API gateway"),
    ],
  },
  {
    name: "Service",
    group: "Architecture",
    elements: [
      rect(0, 0, 150, 80, { fill: FILL.blue }),
      shape(regular(30, 40, 16, 8, -90), { fill: FILL.white }),
      ellipse(24, 34, 12, 12, { fill: FILL.blue }),
      text(56, 28, "Service", { fontSize: 20 }),
    ],
  },
  {
    name: "Function (serverless)",
    group: "Architecture",
    elements: [
      rect(0, 0, 90, 90, { fill: FILL.orange }),
      text(45, 20, "λ", { fontSize: 36, align: "center" }),
      caption(90, 90, "Function"),
    ],
  },
  {
    name: "User",
    group: "Architecture",
    elements: [
      ellipse(28, 0, 44, 44, { fill: FILL.yellow }),
      shape(arc(50, 100, 46, 46, 180, 360), { fill: FILL.yellow }),
      caption(100, 100, "User"),
    ],
  },
  {
    name: "Browser",
    group: "Architecture",
    elements: [
      rect(0, 0, 180, 120, { fill: FILL.white }),
      poly([
        [0, 26],
        [180, 26],
      ]),
      ...[14, 30, 46].map((x, i) =>
        ellipse(x - 5, 8, 10, 10, { fill: [FILL.red, FILL.yellow, FILL.green][i] ?? FILL.white }),
      ),
      rect(62, 6, 106, 14, { fill: FILL.gray }),
      caption(180, 120, "Web app"),
    ],
  },
  {
    name: "Mobile app",
    group: "Architecture",
    elements: [
      rect(0, 0, 70, 130, { fill: FILL.white }),
      rect(8, 16, 54, 92, { fill: FILL.cyan, rounded: false }),
      poly([
        [27, 8],
        [43, 8],
      ]),
      ellipse(29, 113, 12, 12, {}),
      caption(70, 130, "Mobile"),
    ],
  },
  {
    name: "Desktop",
    group: "Architecture",
    elements: [
      rect(0, 0, 150, 100, { fill: FILL.white }),
      rect(10, 10, 130, 72, { fill: FILL.cyan, rounded: false }),
      shape(
        [
          [60, 100],
          [90, 100],
          [96, 122],
          [54, 122],
        ],
        { fill: FILL.gray },
      ),
      caption(150, 122, "Desktop"),
    ],
  },
  {
    name: "Document",
    group: "Architecture",
    elements: [
      shape(
        [
          [0, 0],
          [64, 0],
          [90, 26],
          [90, 120],
          [0, 120],
        ],
        { fill: FILL.white },
      ),
      poly([
        [64, 0],
        [64, 26],
        [90, 26],
      ]),
      ...[48, 66, 84, 102].map((y) =>
        poly([
          [14, y],
          [y === 102 ? 54 : 76, y],
        ]),
      ),
      caption(90, 120, "Document"),
    ],
  },
  {
    name: "Lock / auth",
    group: "Architecture",
    elements: [
      poly(arc(45, 46, 26, 30, 180, 360), {}),
      rect(4, 44, 82, 66, { fill: FILL.yellow }),
      ellipse(38, 64, 14, 14, { fill: INK }),
      poly([
        [45, 76],
        [45, 94],
      ]),
      caption(90, 110, "Auth"),
    ],
  },
  {
    name: "Event / message",
    group: "Architecture",
    elements: [
      rect(0, 0, 120, 80, { fill: FILL.white, rounded: false }),
      poly([
        [0, 0],
        [60, 44],
        [120, 0],
      ]),
      caption(120, 80, "Event"),
    ],
  },
  {
    name: "Boundary / zone",
    group: "Architecture",
    elements: [
      rect(0, 0, 360, 220, { dashed: true, fill: "transparent" }),
      text(16, 12, "Zone", { fontSize: 20 }),
    ],
  },

  // Cloud & infrastructure
  {
    name: "Cloud",
    group: "Cloud & infra",
    elements: [
      shape(
        [
          [30, 100],
          [6, 86],
          [8, 58],
          [34, 46],
          [44, 18],
          [78, 6],
          [108, 18],
          [124, 40],
          [154, 42],
          [174, 64],
          [168, 92],
          [144, 102],
        ],
        { fill: FILL.cyan, smooth: true },
      ),
      text(90, 54, "Cloud", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Storage bucket",
    group: "Cloud & infra",
    elements: [
      shape(
        [
          [0, 14],
          [16, 110],
          [94, 110],
          [110, 14],
        ],
        { fill: FILL.green },
      ),
      ellipse(0, 0, 110, 28, { fill: FILL.green }),
      caption(110, 110, "Bucket"),
    ],
  },
  {
    name: "CDN / globe",
    group: "Cloud & infra",
    elements: [
      ellipse(0, 0, 100, 100, { fill: FILL.blue }),
      ellipse(28, 0, 44, 100, {}),
      poly([
        [2, 50],
        [98, 50],
      ]),
      poly(arc(50, 6, 44, 22, 20, 160)),
      poly(arc(50, 94, 44, 22, 200, 340)),
      caption(100, 100, "CDN"),
    ],
  },
  {
    name: "Firewall",
    group: "Cloud & infra",
    elements: [
      rect(0, 0, 120, 90, { fill: FILL.red, rounded: false }),
      ...[30, 60].map((y) =>
        poly([
          [0, y],
          [120, y],
        ]),
      ),
      ...(
        [
          [40, 0],
          [80, 0],
          [20, 30],
          [60, 30],
          [100, 30],
          [40, 60],
          [80, 60],
        ] as Pt[]
      ).map(([x, y]) =>
        poly([
          [x, y],
          [x, y + 30],
        ]),
      ),
      caption(120, 90, "Firewall"),
    ],
  },
  {
    name: "Container",
    group: "Cloud & infra",
    elements: [
      rect(0, 0, 150, 100, { fill: FILL.cyan }),
      ...[0, 1, 2].map((i) => rect(18 + i * 40, 46, 34, 30, { fill: FILL.white, rounded: false })),
      rect(58, 14, 34, 30, { fill: FILL.white, rounded: false }),
      caption(150, 100, "Container"),
    ],
  },
  {
    name: "Kubernetes pod",
    group: "Cloud & infra",
    elements: [
      shape(regular(55, 55, 55, 7), { fill: FILL.blue }),
      shape(regular(55, 57, 22, 6, -90), { fill: FILL.white }),
      caption(110, 110, "Pod"),
    ],
  },
  {
    name: "Cluster / VPC",
    group: "Cloud & infra",
    elements: [
      rect(0, 0, 420, 260, { fill: "transparent", dashed: true }),
      rect(0, 0, 120, 34, { fill: FILL.gray }),
      text(14, 6, "VPC", { fontSize: 20 }),
    ],
  },
  {
    name: "Monitoring",
    group: "Cloud & infra",
    elements: [
      rect(0, 0, 140, 90, { fill: FILL.white }),
      poly([
        [14, 66],
        [40, 46],
        [60, 58],
        [88, 24],
        [110, 40],
        [126, 18],
      ]),
      caption(140, 90, "Monitoring"),
    ],
  },

  // Flowchart
  {
    name: "Start / end",
    group: "Flowchart",
    elements: [
      ellipse(0, 0, 160, 60, { fill: FILL.green }),
      text(80, 18, "Start", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Process",
    group: "Flowchart",
    elements: [
      rect(0, 0, 160, 80, { fill: FILL.blue }),
      text(80, 28, "Process", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Decision",
    group: "Flowchart",
    elements: [
      { type: "diamond", x: 0, y: 0, width: 150, height: 110, fill: FILL.yellow },
      text(75, 43, "?", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Input / output",
    group: "Flowchart",
    elements: [
      shape(
        [
          [30, 0],
          [180, 0],
          [150, 80],
          [0, 80],
        ],
        { fill: FILL.violet },
      ),
      text(90, 28, "Data", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Document (flow)",
    group: "Flowchart",
    elements: [
      shape(
        [
          [0, 0],
          [160, 0],
          [160, 76],
          [120, 70],
          [80, 82],
          [40, 94],
          [0, 86],
        ],
        { fill: FILL.white },
      ),
      text(80, 28, "Report", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Subroutine",
    group: "Flowchart",
    elements: [
      rect(0, 0, 200, 80, { fill: FILL.orange, rounded: false }),
      poly([
        [16, 0],
        [16, 80],
      ]),
      poly([
        [184, 0],
        [184, 80],
      ]),
      text(100, 28, "Subroutine", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Manual input",
    group: "Flowchart",
    elements: [
      shape(
        [
          [0, 24],
          [160, 0],
          [160, 80],
          [0, 80],
        ],
        { fill: FILL.cyan },
      ),
      text(80, 38, "Input", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Delay",
    group: "Flowchart",
    elements: [
      shape([[0, 0], [100, 0], ...arc(100, 40, 40, 40, -90, 90).slice(1), [0, 80]], {
        fill: FILL.gray,
      }),
      text(66, 28, "Wait", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Connector",
    group: "Flowchart",
    elements: [
      ellipse(0, 0, 50, 50, { fill: FILL.white }),
      text(25, 12, "A", { fontSize: 20, align: "center" }),
    ],
  },
  {
    name: "Error",
    group: "Flowchart",
    elements: [
      shape(regular(45, 45, 45, 8, -67.5), { fill: FILL.red }),
      text(45, 30, "!", { fontSize: 28, align: "center" }),
      caption(90, 90, "Error"),
    ],
  },

  // State machines & UML
  {
    name: "State",
    group: "State & UML",
    elements: [
      rect(0, 0, 160, 90, { fill: FILL.violet }),
      poly([
        [0, 34],
        [160, 34],
      ]),
      text(80, 6, "State", { fontSize: 20, align: "center" }),
      text(10, 44, "entry / do()", { fontSize: 16 }),
    ],
  },
  { name: "Initial state", group: "State & UML", elements: [ellipse(0, 0, 36, 36, { fill: INK })] },
  {
    name: "Final state",
    group: "State & UML",
    elements: [ellipse(0, 0, 44, 44, { fill: FILL.white }), ellipse(9, 9, 26, 26, { fill: INK })],
  },
  {
    name: "Choice",
    group: "State & UML",
    elements: [{ type: "diamond", x: 0, y: 0, width: 50, height: 50, fill: FILL.white }],
  },
  {
    name: "Fork / join bar",
    group: "State & UML",
    elements: [rect(0, 0, 160, 12, { fill: INK, rounded: false })],
  },
  {
    name: "Note",
    group: "State & UML",
    elements: [
      shape(
        [
          [0, 0],
          [130, 0],
          [150, 20],
          [150, 100],
          [0, 100],
        ],
        { fill: FILL.yellow },
      ),
      poly([
        [130, 0],
        [130, 20],
        [150, 20],
      ]),
      text(12, 30, "Note", { fontSize: 20 }),
    ],
  },
  {
    name: "Class",
    group: "State & UML",
    elements: [
      rect(0, 0, 170, 130, { fill: FILL.white, rounded: false }),
      poly([
        [0, 36],
        [170, 36],
      ]),
      poly([
        [0, 82],
        [170, 82],
      ]),
      text(85, 8, "Class", { fontSize: 20, align: "center" }),
      text(10, 44, "- field: Type", { fontSize: 16 }),
      text(10, 92, "+ method()", { fontSize: 16 }),
    ],
  },
  {
    name: "Swimlane",
    group: "State & UML",
    elements: [
      rect(0, 0, 520, 160, { fill: "transparent", rounded: false }),
      rect(0, 0, 44, 160, { fill: FILL.gray, rounded: false }),
      text(10, 60, "Lane", { fontSize: 16 }),
    ],
  },

  // Isometric solids, in the board's own projection (2:1)
  {
    name: "Iso block",
    group: "Isometric",
    elements: [
      shape(
        [
          [0, 30],
          [60, 60],
          [60, 110],
          [0, 80],
        ],
        { fill: "#74c0fc" },
      ),
      shape(
        [
          [60, 60],
          [120, 30],
          [120, 80],
          [60, 110],
        ],
        { fill: "#4dabf7" },
      ),
      shape(
        [
          [0, 30],
          [60, 0],
          [120, 30],
          [60, 60],
        ],
        { fill: FILL.blue },
      ),
    ],
  },
  {
    name: "Iso slab",
    group: "Isometric",
    elements: [
      shape(
        [
          [0, 30],
          [60, 60],
          [60, 76],
          [0, 46],
        ],
        { fill: "#8ce99a" },
      ),
      shape(
        [
          [60, 60],
          [120, 30],
          [120, 46],
          [60, 76],
        ],
        { fill: "#69db7c" },
      ),
      shape(
        [
          [0, 30],
          [60, 0],
          [120, 30],
          [60, 60],
        ],
        { fill: FILL.green },
      ),
    ],
  },
  {
    name: "Iso cylinder",
    group: "Isometric",
    elements: [...cylinder(0, 0, 110, 110, 44, FILL.violet, 0)],
  },
  {
    name: "Iso floor",
    group: "Isometric",
    elements: [
      shape(
        [
          [0, 80],
          [160, 0],
          [320, 80],
          [160, 160],
        ],
        { fill: FILL.gray, dashed: true },
      ),
    ],
  },
];

/** Library shapes by group, in display order. */
export const LIBRARY_GROUPS = [
  "Architecture",
  "Cloud & infra",
  "Flowchart",
  "State & UML",
  "Isometric",
] as const;

/**
 * The shape as Excalidraw element skeletons: hand-drawn ink, solid pastel fills, and a shared
 * group id so it moves as one.
 */
export function toSkeletons(s: LibraryShape, groupId: string): Record<string, unknown>[] {
  return s.elements.map((e) => {
    const base = {
      x: e.x,
      y: e.y,
      strokeColor: e.stroke ?? INK,
      backgroundColor: e.fill && e.fill !== "transparent" ? e.fill : "transparent",
      fillStyle: "solid",
      strokeWidth: e.strokeWidth ?? 2,
      strokeStyle: e.dashed ? "dashed" : "solid",
      roughness: 1,
      groupIds: [groupId],
    };
    switch (e.type) {
      case "rectangle":
        return {
          ...base,
          type: e.type,
          width: e.width,
          height: e.height,
          roundness: e.rounded === false ? null : { type: 3 },
        };
      case "ellipse":
      case "diamond":
        return {
          ...base,
          type: e.type,
          width: e.width,
          height: e.height,
          roundness: e.type === "diamond" ? { type: 2 } : null,
        };
      case "line":
        return {
          ...base,
          type: "line",
          points: e.points,
          roundness: e.smooth ? { type: 2 } : null,
        };
      case "arrow":
        return {
          ...base,
          type: "arrow",
          points: e.points,
          endArrowhead: "arrow",
          roundness: { type: 2 },
        };
      case "text": {
        // With `textAlign: "center"`, Excalidraw centres the text on `x` itself.
        return {
          ...base,
          type: "text",
          text: e.text,
          fontSize: e.fontSize ?? 20,
          fontFamily: 1, // Virgil, the classic Excalidraw hand
          textAlign: e.align ?? "left",
          backgroundColor: "transparent",
        };
      }
    }
  });
}
