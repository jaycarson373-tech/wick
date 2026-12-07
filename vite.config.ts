/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// In dev and preview, /api/* runs the same handlers Vercel runs.
const ROUTES = ["metadata", "create", "send"];

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
    plugins: [
      react(),
      {
        name: "local-api",
        configureServer(server) {
          for (const name of ROUTES) {
            server.middlewares.use(`/api/${name}`, async (req, res) => {
              let body = "";
              for await (const chunk of req) {
                body += chunk;
                if (body.length > 6_000_000) { res.statusCode = 413; return res.end(); }
              }
              const handler = (await server.ssrLoadModule(`/api/${name}.ts`)).default;
              const response: any = {
                setHeader: (k: string, v: string) => res.setHeader(k, v),
                status: (n: number) => { res.statusCode = n; return response; },
                json: (v: unknown) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(v)); },
                send: (v: string | Uint8Array) => res.end(v),
              };
              await handler({ method: req.method, headers: req.headers, url: req.url, body: body ? JSON.parse(body) : undefined }, response);
            });
          }
        },
      },
    ],
    build: { chunkSizeWarningLimit: 1500 },
    test: { include: ["tests/**/*.test.ts"] },
  };
});
