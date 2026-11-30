import react from "@vitejs/plugin-react";
import type { NodeHttp1Handler } from "srvx";
import { toNodeHandler } from "srvx/node";
import { defineConfig, loadEnv, type Plugin } from "vite";

/** In development, answers /api/* with server.ts, reloading it when it changes. */
function api(): Plugin {
  return {
    name: "api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        try {
          const { default: app } = await server.ssrLoadModule("/server.ts");
          // Vite serves HTTP/1, so the handler is the HTTP/1 kind.
          await (toNodeHandler(app.fetch) as NodeHttp1Handler)(req, res);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Puts SECLAI_* on process.env for server.ts, from ../.env (shared by the examples,
  // for the API key), then from this example's .env. They never reach the browser.
  Object.assign(process.env, loadEnv(mode, "..", "SECLAI_"), loadEnv(mode, ".", "SECLAI_"));
  return { plugins: [react(), api()] };
});
