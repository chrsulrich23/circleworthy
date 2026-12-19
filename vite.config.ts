import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { brand } from "./shared/brand";

const theme = "#15343D";
const paper = "#F7F9F9";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "brand-html",
      transformIndexHtml(html) {
        return html
          .replaceAll("__APP_NAME__", brand.name)
          .replaceAll("__APP_TAGLINE__", brand.tagline)
          .replaceAll("__APP_DISPLAY__", brand.display)
          .replaceAll("__APP_DOMAIN__", brand.domain);
      },
    },
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "icon-192.png", "icon-512.png"],
      manifest: {
        name: brand.name,
        short_name: brand.name,
        description: brand.tagline,
        theme_color: theme,
        background_color: paper,
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/api"),
            handler: "NetworkOnly",
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": process.env.VITE_API_PROXY || "http://127.0.0.1:8787",
    },
  },
});
