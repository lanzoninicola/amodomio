import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  find: vi.fn(),
  upsert: vi.fn(),
  tx: vi.fn(),
  parse: vi.fn(),
}));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: mocks.auth },
}));
vi.mock("~/lib/prisma/client.server", () => ({
  default: {
    financialMonthlyClose: { findMany: vi.fn(), findUnique: mocks.find },
    $transaction: mocks.tx,
  },
}));
vi.mock("~/domain/finance/monthly-close-excel.server", () => ({
  parseMonthlyCloseExcel: mocks.parse,
}));
import { action } from "./admin.financeiro.fechamento-mensal._index";
const values = {
  referenceMonth: 7,
  referenceYear: 2026,
  receitaExtratoBancoAmount: 300,
  custoFixoTotalAmount: 50,
  custoVariavelTotalAmount: 100,
};
async function call(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const response = await action({
    request: new Request(
      "http://localhost/admin/financeiro/fechamento-mensal",
      { method: "POST", body }
    ),
    params: {},
    context: {},
  });
  return { status: response.status, body: await response.json() };
}
describe("monthly close import action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ id: "user" });
    mocks.find.mockResolvedValue(null);
    mocks.upsert.mockImplementation(async ({ create }) => ({
      ...create,
      id: "close",
      updatedAt: new Date(),
    }));
    mocks.tx.mockImplementation(async (cb) =>
      cb({
        financialMonthlyClose: { findUnique: mocks.find, upsert: mocks.upsert },
      })
    );
  });
  it("rejects unauthenticated requests before parsing or writing", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await call({ intent: "import-save" })).status).toBe(401);
    expect(mocks.tx).not.toHaveBeenCalled();
  });
  it("requires review", async () => {
    const r = await call({
      intent: "import-save",
      values: JSON.stringify(values),
    });
    expect(r.body.ok).toBe(false);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("merges preserved fields and uses a single upsert by period", async () => {
    mocks.find.mockResolvedValue({
      updatedAt: new Date("2026-01-01"),
      notes: "preserve",
      vendaCartaoAmount: 100,
      taxaCartaoPerc: 2,
    });
    const r = await call({
      intent: "import-save",
      values: JSON.stringify(values),
      version: "2026-01-01T00:00:00.000Z",
      reviewed: "true",
      overwrite: "true",
    });
    expect(r.body.ok).toBe(true);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          referenceYear_referenceMonth: {
            referenceMonth: 7,
            referenceYear: 2026,
          },
        },
        update: expect.objectContaining({
          notes: "preserve",
          vendaCartaoAmount: 100,
          resultadoLiquidoAmount: 150,
        }),
      })
    );
  });
  it("requires overwrite confirmation for existing periods", async () => {
    mocks.find.mockResolvedValue({ updatedAt: new Date("2026-01-01") });
    const r = await call({
      intent: "import-save",
      values: JSON.stringify(values),
      version: "2026-01-01T00:00:00.000Z",
      reviewed: "true",
    });
    expect(r.body.ok).toBe(false);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("detects an intervening change before writing", async () => {
    mocks.find.mockResolvedValue({ updatedAt: new Date("2026-01-02") });
    const r = await call({
      intent: "import-save",
      values: JSON.stringify(values),
      version: "2026-01-01T00:00:00.000Z",
      reviewed: "true",
      overwrite: "true",
    });
    expect(r.body.message).toContain("mudou");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("reimports with the same unique period rather than creating duplicates", async () => {
    await call({
      intent: "import-save",
      values: JSON.stringify(values),
      reviewed: "true",
    });
    await call({
      intent: "import-save",
      values: JSON.stringify(values),
      reviewed: "true",
    });
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    expect(mocks.upsert.mock.calls[0][0].where).toEqual(
      mocks.upsert.mock.calls[1][0].where
    );
  });
});
