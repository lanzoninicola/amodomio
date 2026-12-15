import { expect, it } from "vitest";
import { suitableInboxDay } from "./inbox-day";
it("includes Sao Paulo evening past UTC midnight and excludes the next local day", () => {
  const { createdAt } = suitableInboxDay("2026-11-24");
  expect(createdAt.gte.toISOString()).toBe("2026-11-24T03:00:00.000Z");
  expect(createdAt.lt.toISOString()).toBe("2026-11-25T03:00:00.000Z");
  const contains = (value: string) => new Date(value) >= createdAt.gte && new Date(value) < createdAt.lt;
  expect(contains("2026-11-25T02:59:59.999Z")).toBe(true);
  expect(contains("2026-11-25T03:00:00Z")).toBe(false);
  expect(contains("2026-11-24T02:59:59Z")).toBe(false);
});
it("handles month boundaries and rejects nonexistent dates", () => {
  expect(suitableInboxDay("2026-11-30").createdAt.lt.toISOString()).toBe("2026-12-01T03:00:00.000Z");
  for (const date of ["2026-02-30", "24/11/2026", "2026-13-01", ""])
    expect(() => suitableInboxDay(date)).toThrow("Data inválida");
});
