import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    // Open Food Facts' APIs don't reliably allow browser calls from other sites, so proxy them.
    proxy: {
      "/api/off": {
        target: "https://search.openfoodfacts.org",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/off/, ""),
        headers: { "User-Agent": "snaccurate/0.1 (food log)" },
      },
      // Barcode lookups (one product by its code).
      "/api/barcode": {
        target: "https://world.openfoodfacts.org",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/barcode/, "/api/v2/product"),
        headers: { "User-Agent": "snaccurate/0.1 (food log)" },
      },
    },
  },
});
