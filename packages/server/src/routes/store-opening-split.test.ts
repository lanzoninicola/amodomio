import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  getStatus: vi.fn(),
  setOverride: vi.fn(),
}));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: mocks.authenticate },
}));
vi.mock("~/domain/store-opening/store-opening-status.server", () => ({
  getStoreOpeningStatus: mocks.getStatus,
  setStoreOpeningOverride: mocks.setOverride,
}));

import * as publicRoute from "../../../../apps/public/app/routes/api.store-opening-status";
import { action } from "../../../../apps/zeus/app/routes/api.store-opening-status";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getStatus.mockResolvedValue({ status: { isOpen: true }, override: "auto" });
});

it("keeps public status readable without loading administrative authentication", async () => {
  const response = await publicRoute.loader({} as never);
  expect(await response.json()).toMatchObject({ isOpen: true, override: "auto" });
  expect(mocks.authenticate).not.toHaveBeenCalled();
  expect(publicRoute).not.toHaveProperty("action");
});

it("rejects unauthenticated override updates before writing", async () => {
  const denied = new Response(null, { status: 302, headers: { Location: "/login" } });
  mocks.authenticate.mockRejectedValue(denied);
  const request = new Request("https://zeus.example/api/store-opening-status", {
    method: "POST", body: new URLSearchParams({ override: "closed" }),
  });
  await expect(action({ request } as never)).rejects.toBe(denied);
  expect(mocks.setOverride).not.toHaveBeenCalled();
});

it("preserves authenticated override updates in Zeus", async () => {
  mocks.authenticate.mockResolvedValue({ id: "operator" });
  const request = new Request("https://zeus.example/api/store-opening-status", {
    method: "POST", body: new URLSearchParams({ override: "closed" }),
  });
  const response = await action({ request } as never);
  expect(await response.json()).toEqual({ ok: true, override: "closed" });
  expect(mocks.setOverride).toHaveBeenCalledWith("closed");
});
