import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { sanitizeRedirectPath } from "@/lib/auth";
import { checkRateLimit, resetRateLimitsForTest } from "@/lib/rate-limit";

describe("auth redirect sanitization", () => {
  it("allows safe relative paths and rejects open redirects", () => {
    expect(sanitizeRedirectPath("/my-bookings")).toBe("/my-bookings");
    expect(sanitizeRedirectPath("/?unit=202")).toBe("/?unit=202");
    expect(sanitizeRedirectPath("//evil.example.com")).toBeUndefined();
    expect(sanitizeRedirectPath("https://evil.example.com")).toBeUndefined();
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeRedirectPath(null)).toBeUndefined();
  });
});

describe("rate limiter", () => {
  it("blocks requests over the window quota and resets after the window", () => {
    resetRateLimitsForTest();
    const key = "enquiry:203.0.113.10";
    const t0 = 1_000_000;

    expect(checkRateLimit(key, 2, 60_000, t0).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000, t0 + 100).allowed).toBe(true);

    const blocked = checkRateLimit(key, 2, 60_000, t0 + 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    const afterWindow = checkRateLimit(key, 2, 60_000, t0 + 60_001);
    expect(afterWindow.allowed).toBe(true);
  });
});

describe("client bundle secret hygiene", () => {
  it("never references SUPABASE_SERVICE_ROLE_KEY or sb_secret_ in browser modules", () => {
    const clientDirs = ["src/routes", "src/components", "src/hooks"];
    const rootDir = process.cwd();

    for (const dir of clientDirs) {
      const fullDir = path.join(rootDir, dir);
      const entries = fs.readdirSync(fullDir, { withFileTypes: true, recursive: true });
      for (const entry of entries) {
        if (!entry.isFile() || !/\.(ts|tsx)$/.test(entry.name)) continue;
        const filePath = path.join(entry.parentPath, entry.name);
        const content = fs.readFileSync(filePath, "utf8");
        expect(content).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
        expect(content).not.toContain("sb_secret_");
      }
    }
  });
});
