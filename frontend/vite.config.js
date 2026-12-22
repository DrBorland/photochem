// frontend\vite.config.js
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // В проекте JSX лежит в .js-файлах (наследие CRA)
  esbuild: {
    loader: "jsx",
    include: /src\/.*\.js$/,
    exclude: [],
  },
  optimizeDeps: {
    esbuildOptions: {
      loader: { ".js": "jsx" },
    },
  },
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: "http://localhost:8001",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "build",
    assetsDir: "static",
    sourcemap: false,
    rollupOptions: {
      output: {
        // Крупные библиотеки — в отдельные чанки: они меняются реже кода и
        // кэшируются браузером; xlsx к тому же грузится только при импорте.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("/xlsx/")) return "xlsx";
          if (id.includes("@tanstack")) return "query";
          if (id.includes("i18next")) return "i18n";
          if (id.includes("react-markdown") || id.includes("/remark-") || id.includes("/rehype-")) {
            return "markdown";
          }
          if (id.includes("react-icons")) return "icons";
          if (id.includes("/react/") || id.includes("react-dom") || id.includes("/scheduler/")) {
            return "react";
          }
          return undefined;
        },
        entryFileNames: "static/js/main.[hash].js",
        chunkFileNames: "static/js/[name].[hash].js",
        assetFileNames: (assetInfo) => {
          const name = assetInfo.name || "";
          if (name.endsWith(".css")) return "static/css/[name].[hash][extname]";
          return "static/media/[name].[hash][extname]";
        },
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/setupTests.js",
  },
});