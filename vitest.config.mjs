import { configDefaults, defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// Testes usam ambos os destinos; os builds isolam ~/routes por aplicação.
export default defineConfig({
  plugins: [tsconfigPaths({ projects: ["./tsconfig.json"] })],
  define: { __APP_VERSION__: JSON.stringify("test") },
  test: {
    exclude: [...configDefaults.exclude, "**/build/**", "scripts/verify-web-split.test.mjs"],
  },
});
