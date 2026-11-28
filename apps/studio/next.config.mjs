/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: served by Vercel at the domain root, or by GitHub Pages under /relay.
  // Set NEXT_PUBLIC_BASE_PATH=/relay for GitHub Pages (see .github/workflows/studio-pages.yml).
  output: "export",
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  // /relay/agents/ → agents/index.html, which every static host serves without rewrites.
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // The SDK is a workspace package compiled to ESM.
  transpilePackages: ["@relay-protocol/sdk"],
  // Turbopack (default in Next 16). Anchor's browser bundle still contains a dead
  // `require("fs")` (NodeWallet.local); alias Node built-ins to an empty module in the browser.
  // Buffer is polyfilled in src/lib/polyfills.ts.
  turbopack: {
    resolveAlias: {
      fs: { browser: "./src/lib/empty-module.ts" },
      path: { browser: "./src/lib/empty-module.ts" },
      os: { browser: "./src/lib/empty-module.ts" },
    },
  },
};

export default nextConfig;
