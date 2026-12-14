import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { setTimeout as delay } from "node:timers/promises";

const target =
  "http://127.0.0.1:" + (process.env.SMARTCLASSROOM_API_PORT || "4000");

// During node --watch restarts Vite can still serve the UI. Wait before
// forwarding the body so an upload is never submitted twice.
const careerProxy = {
  name: "career-api-readiness",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (
        !/^\/api\/career\/(resume-analysis|tasks|resumes)(?:[/?]|$)/.test(
          req.url,
        )
      )
        return next();
      const deadline = Date.now() + 9000;
      while (!res.destroyed) {
        try {
          const response = await fetch(target + "/api/health", {
            signal: AbortSignal.timeout(900),
          });
          if (response.ok && (await response.json()).status === "ok") break;
          await response.body?.cancel();
        } catch {
          // The API has not finished reconnecting to MongoDB.
        }
        if (Date.now() >= deadline) {
          res.writeHead(503, {
            "Content-Type": "application/json",
            "Retry-After": "3",
          });
          res.end(
            JSON.stringify({
              error: {
                message:
                  "The classroom API is offline. Check the server and MongoDB connection, then retry.",
              },
            }),
          );
          return;
        }
        await delay(450);
      }
      if (!res.destroyed) next();
    });
  },
};
export default defineConfig({
  plugins: [react(), tailwindcss(), careerProxy],
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    proxy: {
      "/api": {
        target,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ["recharts"],
          vendor: ["react", "react-dom", "react-router-dom"],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.js"],
    css: false,
  },
});
