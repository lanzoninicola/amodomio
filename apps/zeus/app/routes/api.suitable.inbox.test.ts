import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn(), settings: vi.fn(), event: vi.fn(), count: vi.fn(), imported: vi.fn(), rows: vi.fn(), process: vi.fn(), wait: vi.fn() }));
vi.mock("@vercel/functions", () => ({ waitUntil: m.wait }));
vi.mock("~/domain/auth/google.server", () => ({ authenticator: { isAuthenticated: m.auth } }));
vi.mock("~/domain/suitable/suitable-settings.server", () => ({ getSuitableSettings: m.settings }));
vi.mock("~/domain/suitable/process-pending.server", () => ({ processSuitablePendingOrders: m.process }));
vi.mock("~/lib/prisma/client.server", () => ({ default: {
  suitableWebhookEvent: { findFirst: m.event },
  suitableOrderInbox: { count: m.count, findFirst: m.imported, findMany: m.rows },
} }));
import { loader } from "./api.suitable.inbox";
beforeEach(() => {
  vi.clearAllMocks(); m.auth.mockResolvedValue({ id: "user" }); m.settings.mockResolvedValue({ paused: false });
  m.event.mockResolvedValue(null); m.count.mockResolvedValue(0); m.imported.mockResolvedValue(null); m.rows.mockResolvedValue([]); m.process.mockResolvedValue(undefined);
});
it("scopes orders, failure count, import status and recovery to the selected day", async () => {
  const result = await loader({ request: new Request("https://example.com/api/suitable/inbox?date=2026-11-24") } as any);
  expect(await result.json()).toMatchObject({ date: "2026-11-24", orders: [], status: { errorCount: 0 } });
  const createdAt = { gte: new Date("2026-11-24T03:00:00Z"), lt: new Date("2026-11-25T03:00:00Z") };
  for (const fn of [m.rows, m.count, m.imported, m.event])
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ createdAt }) }));
  expect(m.process).toHaveBeenCalledWith(createdAt);
});
it("rejects invalid dates before querying or processing orders", async () => {
  const result = await loader({ request: new Request("https://example.com/api/suitable/inbox?date=2026-02-30") } as any);
  expect(result.status).toBe(400); expect(m.rows).not.toHaveBeenCalled(); expect(m.process).not.toHaveBeenCalled();
});
