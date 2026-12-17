import { describe, expect, it } from "vitest";
import { centredCrop } from "../src/export/timelapse";

describe("centredCrop", () => {
  it("crops the letterbox off a wide canvas", () => {
    expect(centredCrop(1000, 500, 1)).toEqual({ x: 250, y: 0, w: 500, h: 500 });
  });
  it("crops top and bottom off a tall canvas", () => {
    expect(centredCrop(400, 600, 2)).toEqual({ x: 0, y: 200, w: 400, h: 200 });
  });
});
