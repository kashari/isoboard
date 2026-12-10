import { describe, expect, it } from "vitest";
import { LIBRARY, LIBRARY_GROUPS, toSkeletons } from "@/lib/sketch-library";
import { importValue } from "@/lib/import-diagram";
import { useDiagram } from "@/store/diagram";

describe("Excalidraw sheet", () => {
  it("offers named shapes in every group, each one group of finite elements", () => {
    expect(new Set(LIBRARY.map((s) => s.name)).size).toBe(LIBRARY.length);
    for (const group of LIBRARY_GROUPS) expect(LIBRARY.some((s) => s.group === group)).toBe(true);
    for (const shape of LIBRARY) {
      const els = toSkeletons(shape, "g");
      expect(els.length).toBeGreaterThan(0);
      for (const e of els) {
        expect(e["groupIds"]).toEqual(["g"]);
        expect(Number.isFinite(e["x"])).toBe(true);
        expect(Number.isFinite(e["y"])).toBe(true);
        // Stroke width is Excalidraw's 1 / 2 / 4, never a box size.
        expect([1, 2, 4]).toContain(e["strokeWidth"]);
      }
    }
  });

  it("closes filled outlines so Excalidraw fills them", () => {
    const db = LIBRARY.find((s) => s.name === "Database")!;
    const body = toSkeletons(db, "g").find((e) => e["type"] === "line")!;
    const pts = body["points"] as [number, number][];
    expect(pts.at(-1)).toEqual(pts[0]);
    expect(body["backgroundColor"]).not.toBe("transparent");
  });

  it("keeps a project's sheet through save and open, and drops a broken one", () => {
    const base = { id: "d", name: "t", nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
    const sketch = { elements: [{ type: "rectangle", id: "r" }], background: "#fff8e7" };
    expect(importValue({ ...base, sketch }).sketch).toEqual(sketch);
    expect(importValue({ ...base, sketch: { elements: "nope" } }).sketch).toBeUndefined();
  });

  it("stores the sheet without touching the board's undo history", () => {
    useDiagram.setState({ past: [], future: [] });
    useDiagram.getState().setSketch({ elements: [{ id: "a" }] });
    expect(useDiagram.getState().diagram.sketch?.elements).toHaveLength(1);
    expect(useDiagram.getState().past).toHaveLength(0);
    expect(useDiagram.getState().saved).toBe(false);
  });
});
