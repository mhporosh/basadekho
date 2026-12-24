import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backend = process.env.VITE_BACKEND ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Keep the browser's Host header so Django builds media URLs on this origin.
    proxy: {
      "/api": { target: backend, changeOrigin: false },
      // /admin itself is a page of the site that opens the panel (AdminDoor); /admin/... is Django.
      "^/(admin/|admin-sw\\.js|static/)": { target: backend, changeOrigin: false },
      "/media": { target: backend, changeOrigin: false },
      "/ws": { target: backend.replace(/^http/, "ws"), ws: true, changeOrigin: false },
    },
  },
});
