import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: [
        "src/lib/auth/**/*.ts",
        "src/lib/data/**/*.ts",
        "src/lib/validation/**/*.ts",
        "src/lib/supabase.ts",
      ],
      reporter: ["text", "json-summary", "html"],
      reportsDirectory: ".lovable/reports/phase1-coverage",
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
