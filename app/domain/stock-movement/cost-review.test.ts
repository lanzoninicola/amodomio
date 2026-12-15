import { describe, expect, it } from "vitest";
import { isCostIncrease } from "./cost-review";

describe("stock import cost review", () => {
  it.each([52.73, 52.720001, 60, 100])("requires review for any increase: %s", (cost) => {
    expect(isCostIncrease(cost, 52.72)).toBe(true);
  });

  it.each([29.33, 52.71, 52.72])("does not require review for lower or equal costs: %s", (cost) => {
    expect(isCostIncrease(cost, 52.72)).toBe(false);
  });

  it.each([null, undefined, 0, -1, NaN, Infinity])("does not compare without a valid historical cost: %s", (cost) => {
    expect(isCostIncrease(60, cost)).toBe(false);
  });

  it.each([null, undefined, 0, -1, NaN, Infinity])("does not flag invalid current costs: %s", (cost) => {
    expect(isCostIncrease(cost, 52.72)).toBe(false);
  });
});
