import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const { flatRoutes, flatRoutesUniversal } = require("@remix-run/dev/dist/config/flat-routes.js");
const inventory = JSON.parse(readFileSync(new URL("../docs/migracao-public-zeus-inventario.json", import.meta.url)));
const ignored = ["**/*.test.{js,jsx,ts,tsx}", "**/*.spec.{js,jsx,ts,tsx}"];
const manifests = Object.fromEntries(["public", "zeus"].map((app) => [
  app, flatRoutes(resolve(`apps/${app}/app`), ignored),
]));
const baseline = flatRoutesUniversal(resolve("app"), inventory.routes.map(({ file }) => resolve(file)));

test("preserves every inventoried route in its destination with the same URL and parent", () => {
  for (const route of inventory.routes) {
    const id = route.file.replace(/^app\//, "").replace(/\.[^.]+$/, "");
    const destinations = route.destination === "ambos" || route.destination === "separar"
      ? ["public", "zeus"] : [route.destination];
    for (const app of destinations) {
      const actual = manifests[app][id];
      assert.ok(actual, `${app}: missing ${id}`);
      if (id === "routes/$" && app === "zeus") continue;
      for (const field of ["path", "index", "parentId"]) {
        assert.equal(actual[field], baseline[id][field], `${app}: ${id}.${field}`);
      }
    }
  }
});

test("Public excludes all administrative routes and Zeus excludes customer pages", () => {
  for (const { file, destination } of inventory.routes) {
    const id = file.replace(/^app\//, "").replace(/\.[^.]+$/, "");
    if (destination === "zeus") assert.equal(manifests.public[id], undefined, id);
    if (destination === "public" && id !== "routes/_index") assert.equal(manifests.zeus[id], undefined, id);
  }
  assert.ok(manifests.zeus["routes/admin_.receitas-tv"]);
  assert.ok(manifests.public["routes/api.push.subscribe"]);
});

test("shared read endpoints expose no public action", () => {
  for (const name of ["api.settings", "api.store-opening-status", "api.media.folder-assets"]) {
    const publicRoute = readFileSync(`apps/public/app/routes/${name}.tsx`, "utf8");
    assert.match(publicRoute, /export \{ loader \}/);
    assert.doesNotMatch(publicRoute, /\baction\b/);
    if (name !== "api.media.folder-assets") {
      assert.match(readFileSync(`apps/zeus/app/routes/${name}.tsx`, "utf8"), /loader, action/);
    }
  }
});
