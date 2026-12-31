import { resolve } from "node:path";
import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/intersection-cam/",
  plugins: [viteReact(), tailwindcss()],
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  build: {
    outDir: "docs",
    emptyOutDir: true,
    rollupOptions: { input: resolve(import.meta.dirname, "index.pages.html") },
  },
});
