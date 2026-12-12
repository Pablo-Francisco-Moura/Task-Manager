import { describe, expect, it } from "vitest";
import { buildBrandIconDataUrl, buildBrandIconSvg, mixOklch } from "./brandIcon";

describe("buildBrandIconSvg", () => {
  it("paints the tile and the check with a gradient from the brand to the accent color", () => {
    const svg = buildBrandIconSvg("#3e8f2d", "#b42d96");

    expect(svg).toContain('<stop offset="0.22" stop-color="#3e8f2d"/>');
    expect(svg).toContain('<stop offset="0.78" stop-color="#b42d96"/>');
    expect(svg).toContain('rx="16" fill="url(#g)"/>');
    expect(svg).toContain('stroke="url(#g)"');
    expect(svg.startsWith("<svg")).toBe(true);
  });

  it("changes with the colors", () => {
    expect(buildBrandIconSvg("#c02055", "#3540c0")).not.toEqual(buildBrandIconSvg("#20a060", "#e0a020"));
  });

  it("rejects colors that are not six digit hex", () => {
    expect(() => buildBrandIconSvg("red", "#3540c0")).toThrow("Invalid brand icon color");
    expect(() => buildBrandIconSvg("#3540c0", "#fff")).toThrow("Invalid brand icon color");
  });

  it("builds an encoded SVG data URL for the favicon", () => {
    const url = buildBrandIconDataUrl("#3e8f2d", "#b42d96");

    expect(url.startsWith("data:image/svg+xml,")).toBe(true);
    expect(decodeURIComponent(url.slice("data:image/svg+xml,".length))).toBe(
      buildBrandIconSvg("#3e8f2d", "#b42d96"),
    );
  });
});

describe("mixOklch", () => {
  it("keeps the ends and returns valid hex colors", () => {
    expect(mixOklch("#3e8f2d", "#b42d96", 0)).toBe("#3e8f2d");
    expect(mixOklch("#3e8f2d", "#b42d96", 1)).toBe("#b42d96");
    expect(mixOklch("#3e8f2d", "#b42d96", 0.5)).toMatch(/^#[\da-f]{6}$/);
  });

  it("keeps the middle of opposite colors saturated instead of gray", () => {
    const middle = mixOklch("#3e8f2d", "#b42d96", 0.5);
    const [r, g, b] = [1, 3, 5].map((index) => Number.parseInt(middle.slice(index, index + 2), 16));

    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeGreaterThan(60);
  });
});
