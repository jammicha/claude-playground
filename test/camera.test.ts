import { describe, expect, it } from "vitest";
import { Camera, FOLLOW_ZOOM, MAX_ZOOM } from "../src/ui/camera";

// A 1200×800 world on a 600×400 canvas: half a pixel per world unit at zoom 1.
const W = 600;
const H = 400;

describe("camera", () => {
  it("shows the whole world, centred, at zoom 1", () => {
    const cam = new Camera(1200, 800);
    expect(cam.scale(W, H)).toBe(0.5);
    expect(cam.toWorld(0, 0, W, H)).toEqual({ x: 0, y: 0 });
    expect(cam.toWorld(W, H, W, H)).toEqual({ x: 1200, y: 800 });
    expect(cam.tiles(W, H)).toEqual([{ ox: 0, oy: 0 }]);
  });

  it("keeps the point under the pointer still while zooming", () => {
    const cam = new Camera(1200, 800);
    const before = cam.toWorld(150, 100, W, H);
    cam.zoomAt(2, 150, 100, W, H);
    const after = cam.toWorld(150, 100, W, H);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(cam.zoom).toBe(2);
  });

  it("clamps zoom and snaps back to the whole world when zoomed all the way out", () => {
    const cam = new Camera(1200, 800);
    cam.zoomAt(100, 10, 10, W, H);
    expect(cam.zoom).toBe(MAX_ZOOM);
    cam.pan(50, 50, W, H);
    cam.zoomAt(0.001, 10, 10, W, H);
    expect(cam.zoom).toBe(1);
    expect([cam.cx, cam.cy]).toEqual([600, 400]);
  });

  it("follows a creature the short way round the wrapped world", () => {
    const cam = new Camera(1200, 800);
    cam.follow(7);
    expect(cam.zoom).toBe(FOLLOW_ZOOM);
    cam.cx = 1190;
    cam.track(10, 400, 0.5);
    // Halfway from 1190 to 10 across the edge is 1200 (= 0), not 600.
    expect(cam.cx === 0 || cam.cx === 1200).toBe(true);
  });

  it("panning stops following and wraps", () => {
    const cam = new Camera(1200, 800);
    cam.follow(1);
    cam.cx = 10;
    cam.pan(30, 0, W, H); // drag right: look further left, across the edge
    expect(cam.following).toBeNull();
    expect(cam.cx).toBeGreaterThan(1100);
  });

  it("draws the wrapped neighbours when the view crosses an edge", () => {
    const cam = new Camera(1200, 800);
    cam.zoom = 4;
    cam.cx = 20;
    cam.cy = 400;
    const tiles = cam.tiles(W, H);
    expect(tiles).toContainEqual({ ox: -1200, oy: 0 });
    expect(tiles).toContainEqual({ ox: 0, oy: 0 });
    expect(tiles).toHaveLength(2);
  });
});
