import { describe, expect, it } from "vitest";
import { Food, ROOT_RESERVE } from "../src/sim/food";
import { Rng } from "../src/sim/rng";
import { Terrain } from "../src/sim/terrain";

function makeFood() {
  return new Food(200, 100, new Terrain(200, 100, new Rng(4)), 3, 0.01);
}

describe("Food", () => {
  it("grazing never goes below the root reserve", () => {
    const food = makeFood();
    const i = food.index(50, 50);
    for (let k = 0; k < 100; k++) food.graze(50, 50, 1);
    expect(food.biomass[i]).toBeCloseTo(food.capacity[i]! * ROOT_RESERVE, 5);
    expect(food.at(50, 50)).toBeCloseTo(0, 5);
    expect(food.graze(50, 50, 1)).toBeCloseTo(0, 5);
  });

  it("regrows grazed cells toward capacity", () => {
    const food = makeFood();
    for (let k = 0; k < 100; k++) food.graze(50, 50, 1);
    const before = food.at(50, 50);
    for (let k = 0; k < 500; k++) food.grow();
    expect(food.at(50, 50)).toBeGreaterThan(before);
    const i = food.index(50, 50);
    expect(food.biomass[i]).toBeLessThanOrEqual(food.capacity[i]! + 1e-6);
  });

  it("wraps coordinates", () => {
    const food = makeFood();
    expect(food.index(-1, -1)).toBe(food.index(199.5, 99.5));
  });
});
