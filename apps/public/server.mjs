// Igual ao remix-serve, mais "trust proxy": atrás do Traefik, request.url precisa ser https.
import { createRequestHandler } from "@remix-run/express";
import { installGlobals } from "@remix-run/node";
import compression from "compression";
import express from "express";
import morgan from "morgan";

installGlobals();
const build = await import("./build/server/index.js");

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(compression());
app.use(build.publicPath, express.static(build.assetsBuildDirectory, { immutable: true, maxAge: "1y" }));
app.use(express.static("public", { maxAge: "1h" }));
app.use(morgan("tiny"));
app.all("*", createRequestHandler({ build, mode: process.env.NODE_ENV }));

const server = app.listen(Number(process.env.PORT || 3000), () => console.log("[public] servidor iniciado"));
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.close());
