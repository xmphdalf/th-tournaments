import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // The unit tests' sample people sign in with a work domain; production sets its own (or none).
    env: { ALLOWED_EMAIL_DOMAIN: "techholding.co", APP_TIME_ZONE: "Asia/Kolkata" },
  },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
