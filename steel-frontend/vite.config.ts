import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/",
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("/node_modules/mediabunny/")) return undefined;
          if (id.includes("katex")) return "katex";
          if (/node_modules\/(react-markdown|remark-|rehype-|unified|micromark|mdast-|hast-|hastscript)/.test(id)) return "markdown";
          if (/node_modules\/(recharts|d3-|victory-)/.test(id)) return "charts";
          if (/node_modules\/(pdfjs-dist|docx-preview|pptx-preview|xlsx)/.test(id)) return "viewers";
          if (/node_modules\/(@xyflow|elkjs|elk-worker)/.test(id)) return "flow";
          if (/node_modules\/(react|react-dom|scheduler|lucide-react)\//.test(id)) return "react";
          return "vendor";
        },
      },
    },
  },
  server: {
    port: 5173,
    host: "127.0.0.1",
    proxy: {
      "/downloads/": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
