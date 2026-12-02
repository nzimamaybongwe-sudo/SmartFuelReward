import { describe, it, expect } from "vitest";
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  hasRole,
} from "../src/server/services/auth.service";
import { generateSixDigitOtp } from "../src/server/services/otp.service";

describe("Phase 1: Auth, RBAC & OTP Services", () => {
  it("hashes and verifies passwords with bcrypt", async () => {
    const hash = await hashPassword("secret123");
    expect(hash).not.toBe("secret123");
    expect(await verifyPassword("secret123", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });

  it("signs and verifies JWT session tokens", async () => {
    const token = await signSessionToken({
      userId: "u-1",
      role: "MANAGER",
      stationId: "st-1",
      name: "Nomsa",
    });
    const decoded = await verifySessionToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.role).toBe("MANAGER");
    expect(decoded?.stationId).toBe("st-1");
  });

  it("enforces server-side RBAC role checks", () => {
    expect(hasRole("ATTENDANT", ["ATTENDANT", "MANAGER", "ADMIN"])).toBe(true);
    expect(hasRole("ATTENDANT", ["MANAGER", "ADMIN"])).toBe(false);
    expect(hasRole("CUSTOMER", ["ATTENDANT"])).toBe(false);
  });

  it("generates 6-digit OTP codes", () => {
    const code = generateSixDigitOtp();
    expect(code).toMatch(/^\d{6}$/);
  });
});
