import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The build goes straight into the Python package, which serves it.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../src/copilot/static", emptyOutDir: true },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
