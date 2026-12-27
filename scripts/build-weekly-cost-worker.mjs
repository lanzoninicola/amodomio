import { build } from "esbuild";
import { resolve } from "node:path";

await build({
  entryPoints: ["scripts/weekly-cost-worker.ts"],
  outfile: "apps/zeus/build/worker/weekly-cost-worker.mjs",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  packages: "external",
  alias: {
    "~": resolve("app"),
    "@": resolve("app"),
    "@config": resolve("app/config"),
    "@amodomio/database/client.server": resolve(
      "packages/database/src/client.server.ts"
    ),
  },
});
console.log("Weekly cost worker built.");
