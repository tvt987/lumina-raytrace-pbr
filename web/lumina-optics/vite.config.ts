import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter(
          (dep) =>
            !dep.includes("ProjectDocsDrawer") &&
            !dep.includes("workbench-deep") &&
            !dep.includes("audio-foley") &&
            !dep.includes("opticsAudioFoley"),
        );
      },
    },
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
          if (
            n.includes("/src/engine/opticsTwin") ||
            n.includes("/src/components/Icons") ||
            n.includes("preload-helper")
          ) {
            return "optics-core";
          }
          if (n.includes("/src/engines/opticsAudioFoley")) {
            return "audio-foley";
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
