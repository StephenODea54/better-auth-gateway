import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { API_PORT, APP_PORT } from "./fixture/statements.ts";

export default defineConfig({
  plugins: [react()],
  root: "fixture",
  server: {
    port: APP_PORT,
    proxy: { "/api": `http://localhost:${API_PORT}` },
    strictPort: true,
  },
});
