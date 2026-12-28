import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PDFKit reads its own data files at run time, and the fonts are loaded by path, so both
  // must be left unbundled and copied into the serverless functions.
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/**": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSerif.ttf", "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSerif-Bold.ttf", "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf", "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf", "./node_modules/pdfkit/js/data/**"],
  },
  // Every page here shows live proposal state, so nothing is statically cached.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
