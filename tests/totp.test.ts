import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, generateSecret, hotp, totp, verifyTotp } from "@/lib/totp";

describe("TOTP two-factor codes", () => {
  it("matches the RFC 4226 test vectors", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(hotp(secret, 0)).toBe("755224");
    expect(hotp(secret, 1)).toBe("287082");
    expect(hotp(secret, 9)).toBe("520489");
  });

  it("round-trips base32", () => {
    const b = Buffer.from("hello world!!");
    expect(base32Decode(base32Encode(b)).toString()).toBe("hello world!!");
  });

  it("verifies current code and tolerates one step of clock drift", () => {
    const s = generateSecret();
    const now = Date.now();
    expect(verifyTotp(s, totp(s, now), now)).toBe(true);
    expect(verifyTotp(s, totp(s, now - 30_000), now)).toBe(true);
    expect(verifyTotp(s, totp(s, now - 120_000), now)).toBe(false);
    expect(verifyTotp(s, "abc", now)).toBe(false);
  });
});
