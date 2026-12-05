import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Rule 5: Normalize Windows backslashes so vendor chunks never collapse into index.js
          const n = id.split("\\").join("/");
          if (
            n.includes("node_modules/react") ||
            n.includes("node_modules/react-dom") ||
            n.includes("node_modules/scheduler")
          ) {
            return "react";
          }
          if (n.includes("node_modules/three")) {
            return "three";
          }
          if (n.includes("/src/graphics/")) {
            return "graphics-aaa";
          }
          if (
            n.includes("/src/components/DeepWorkbench") ||
            n.includes("/src/components/BrdfPrismTab") ||
            n.includes("/src/components/BvhMonteCarloTab") ||
            n.includes("/src/components/ShaderExportTab") ||
            n.includes("/src/engine/shaderExport")
          ) {
            return "workbench-deep";
          }
          return undefined;
        },
      },
    },
  },
});
