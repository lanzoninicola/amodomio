import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { vitePlugin as remix } from "@remix-run/dev";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { installGlobals } from "@remix-run/node";
import mkcert from "vite-plugin-mkcert";
import { RemixVitePWA } from "@vite-pwa/remix";

installGlobals();
// Gera um hash/versão por build com base em timestamp
const buildVersion = `v${new Date().toISOString().replace(/[-:.TZ]/g, "")}`;
const isVitest = process.env.VITEST === "true";
const devWatchIgnored = [
  /graphify-out/,
  /\/build\//,
  /vite\.config\.mjs\.timestamp-/,
];

const { RemixVitePWAPlugin, RemixPWAPreset } = RemixVitePWA();

function ignoreGeneratedFilesForDevServer() {
  return {
    name: "ignore-generated-files-for-dev-server",
    config() {
      return {
        server: {
          watch: {
            ignored: devWatchIgnored,
          },
        },
      };
    },
  };
}

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

export function createApplicationConfig(application) {
  if (!["public", "zeus"].includes(application)) throw new Error("Unknown application");
  const appDirectory = resolve(repositoryRoot, "apps", application, "app");
  return defineConfig(({ command }) => ({
  root: repositoryRoot,
  envDir: repositoryRoot,
  publicDir: resolve(repositoryRoot, "public"),
  resolve: {
    alias: [
      { find: /^~\/routes\//, replacement: `${appDirectory}/routes/` },
      { find: /^@\/routes\//, replacement: `${appDirectory}/routes/` },
      { find: /^@amodomio\/server\//, replacement: `${repositoryRoot}/packages/server/src/` },
      { find: /^@amodomio\/database\//, replacement: `${repositoryRoot}/packages/database/src/` },
      { find: /^~\//, replacement: `${repositoryRoot}/app/` },
      { find: /^@\//, replacement: `${repositoryRoot}/app/` },
      { find: /^@config\//, replacement: `${repositoryRoot}/app/config/` },
      { find: /^@firestore-model\//, replacement: `${repositoryRoot}/app/lib/firestore-model/src/` },
    ],
  },
  define: {
    __APP_VERSION__: JSON.stringify(buildVersion), // para usar no frontend
  },
  server: {
    https: false,
    host: "0.0.0.0", // permite acesso do aplicativo pela rede local
    port: application === "public" ? 3000 : 3001,
    watch: {
      ignored: devWatchIgnored,
    },
  },
  plugins: [
    command === "serve" && ignoreGeneratedFilesForDevServer(),
    !isVitest && command === "serve" && mkcert(),
    remix({
      appDirectory,
      buildDirectory: resolve(repositoryRoot, "apps", application, "build"),
      presets: [RemixPWAPreset()],
      ignoredRouteFiles: [
        "**/*.css",
        "**/*.test.{js,jsx,ts,tsx}",
        "**/*.spec.{js,jsx,ts,tsx}",
      ],
      future: {
        v3_fetcherPersist: true,
        v3_relativeSplatPath: true,
        v3_throwAbortReason: true,
      },
    }),

    RemixVitePWAPlugin({
      registerType: "autoUpdate",
      injectRegister: "auto", // assegura que o registro sera feito
      manifest: {
        name: application === "public" ? "A Modo Mio" : "Zeus",
        short_name: application === "public" ? "A Modo Mio" : "Zeus",
        start_url: application === "public" ? "/" : "/admin",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#262626",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /\.(png|jpe?g|gif|svg|webp)$/,
            handler: "CacheFirst",
            options: {
              cacheName: "images",
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /^\/(sabores|promocoes|ofertas)$/,
            handler: "NetworkFirst",
            options: {
              cacheName: "dynamic-pages",
              expiration: { maxEntries: 20, maxAgeSeconds: 3600 },
            },
          },
        ],
      },
      devOptions: {
        navigateFallback: "/_offline",
      },
    }),

    tsconfigPaths({ projects: [resolve(repositoryRoot, "tsconfig.json")] }),
  ].filter(Boolean),
}));
}
