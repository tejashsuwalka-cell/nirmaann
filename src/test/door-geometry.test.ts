import { describe, expect, it } from "vitest";
import { doorMirror } from "@/lib/door-geometry";
import { blueprintSvg } from "@/lib/blueprint-export";
import { presetLayout } from "@/lib/geometry";

describe("door swing consistency", () => {
  it("keeps left/default hinges on the left and mirrors right hinges", () => {
    expect(doorMirror()).toBe(1);
    expect(doorMirror("left")).toBe(1);
    expect(doorMirror("right")).toBe(-1);
  });
  it("mirrors the exported door when its swing is flipped", () => {
    const layout = presetLayout();
    const sheet = blueprintSvg({ ...layout, doors: layout.doors.map(d => ({ ...d, swing: "right" })) }, { title: "Test", floor: "Ground", date: "Test" }, { paper: "white", ink: "black", faint: "gray" });
    expect(sheet.svg).toContain("scale(-1 1)");
    const left = blueprintSvg(layout, { title: "Test", floor: "Ground", date: "Test" }, { paper: "white", ink: "black", faint: "gray" });
    expect(left.svg).not.toContain("scale(-1 1)");
    expect(left.svg).toContain("A40 40 0 0 0 -20 -40");
  });
});