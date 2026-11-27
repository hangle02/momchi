import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Không có @types/node nên đọc env qua globalThis.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
const API_TARGET = env?.API_TARGET ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Dev: gọi /api/* sẽ được proxy sang FastAPI local.
    // Cổng 8000 bận thì đặt API_TARGET (vd http://localhost:8010).
    proxy: { "/api": API_TARGET },
  },
});
