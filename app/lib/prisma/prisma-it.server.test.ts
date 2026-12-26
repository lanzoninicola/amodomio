import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ disconnect: vi.fn() }));
vi.mock("./client.server", () => ({
  default: { $disconnect: mocks.disconnect },
}));
import { prismaIt } from "./prisma-it.server";

describe("shared Prisma query helper", () => {
  it("keeps the client alive when another query is still pending", async () => {
    let finish!: (value: string) => void;
    const pending = prismaIt(new Promise<string>((resolve) => { finish = resolve; }));
    expect(await prismaIt(Promise.resolve("first"))).toEqual([null, "first"]);
    expect(mocks.disconnect).not.toHaveBeenCalled();
    finish("second");
    expect(await pending).toEqual([null, "second"]);
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });

  it("preserves errors and additional error context without disconnecting", async () => {
    const error = new Error("query failed");
    expect(await prismaIt(Promise.reject(error))).toEqual([error, undefined]);
    expect(await prismaIt(Promise.reject(error), { stage: "query" })).toEqual([
      { stage: "query" }, undefined,
    ]);
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });
});
