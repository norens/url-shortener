import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: {
        bindings: {
          SHORT_URL_BASE: "https://q.nazarf.dev",
          WEB_URL: "https://qurl.nazarf.dev",
        },
      },
    }),
  ],
});
