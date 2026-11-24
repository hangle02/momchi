import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Dev: gọi /api/* sẽ được proxy sang FastAPI local.
    proxy: { "/api": "http://localhost:8000" },
  },
});
