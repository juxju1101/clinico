import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "../../src/lib/auth-server";
import {
  LoginSchema,
  ProfileUpdateSchema,
  SignupSchema,
} from "../../src/lib/auth-validation";

describe("auth validation", () => {
  test("SignupSchema validates username, password length, and confirmPassword match", () => {
    const valid = SignupSchema.safeParse({
      username: "Lena.Meyer_01",
      password: "secure-password-123",
      confirmPassword: "secure-password-123",
    });
    assert.equal(valid.success, true);

    const mismatch = SignupSchema.safeParse({
      username: "lena",
      password: "secure-password-123",
      confirmPassword: "different-password",
    });
    assert.equal(mismatch.success, false);

    const shortUser = SignupSchema.safeParse({
      username: "ab",
      password: "secure-password-123",
      confirmPassword: "secure-password-123",
    });
    assert.equal(shortUser.success, false);

    const badChars = SignupSchema.safeParse({
      username: "lena@example.com",
      password: "secure-password-123",
      confirmPassword: "secure-password-123",
    });
    assert.equal(badChars.success, false);

    const shortPw = SignupSchema.safeParse({
      username: "lena",
      password: "123",
      confirmPassword: "123",
    });
    assert.equal(shortPw.success, false);
  });

  test("LoginSchema requires non-empty username and password", () => {
    assert.equal(
      LoginSchema.safeParse({ username: "lena", password: "pw" }).success,
      true
    );
    assert.equal(
      LoginSchema.safeParse({ username: "   ", password: "pw" }).success,
      false
    );
    assert.equal(
      LoginSchema.safeParse({ username: "lena", password: "" }).success,
      false
    );
  });

  test("ProfileUpdateSchema allows optional bio, semester, university and enforces bounds", () => {
    const emptyOptionals = ProfileUpdateSchema.safeParse({
      username: "lena.meyer",
      bio: "   ",
      semester: "",
      university: "",
    });
    assert.equal(emptyOptionals.success, true);
    if (emptyOptionals.success) {
      assert.equal(emptyOptionals.data.bio, null);
      assert.equal(emptyOptionals.data.semester, null);
      assert.equal(emptyOptionals.data.university, null);
    }

    const withOptionals = ProfileUpdateSchema.safeParse({
      username: "lena.meyer",
      bio: "Cardiology rotation",
      semester: "8",
      university: "LMU Munich",
    });
    assert.equal(withOptionals.success, true);
    if (withOptionals.success) {
      assert.equal(withOptionals.data.semester, 8);
      assert.equal(withOptionals.data.bio, "Cardiology rotation");
      assert.equal(withOptionals.data.university, "LMU Munich");
    }

    const badSemester = ProfileUpdateSchema.safeParse({
      username: "lena.meyer",
      bio: null,
      semester: 99,
      university: null,
    });
    assert.equal(badSemester.success, false);

    const floatSemester = ProfileUpdateSchema.safeParse({
      username: "lena.meyer",
      bio: null,
      semester: "4.5",
      university: null,
    });
    assert.equal(floatSemester.success, false);
  });
});

describe("auth password & session token crypto", () => {
  test("hashPassword and verifyPassword round-trip with scrypt", async () => {
    const hash = await hashPassword("my-strong-passphrase");
    assert.ok(hash.startsWith("scrypt$"));

    assert.equal(await verifyPassword("my-strong-passphrase", hash), true);
    assert.equal(await verifyPassword("wrong-passphrase", hash), false);
    assert.equal(await verifyPassword("my-strong-passphrase", "invalid"), false);
  });

  test("hashSessionToken is deterministic SHA-256 hex", () => {
    const a = hashSessionToken("sample-token");
    const b = hashSessionToken("sample-token");
    const c = hashSessionToken("other-token");
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.equal(a.length, 64);
  });
});
