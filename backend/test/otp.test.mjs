import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { call, load, useFakes } from "./helpers.mjs";

process.env.JWT_SECRET = "test-secret";
for (const name of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]) process.env[name] = "";

const counters = new Map();
let user;

useFakes({
  prisma: {
    user: {
      findUnique: async () => user && { ...user },
      update: async ({ data }) => ({ ...Object.assign(user, data) }),
    },
  },
  redis: {
    incr: async (key) => {
      counters.set(key, (counters.get(key) ?? 0) + 1);
      return counters.get(key);
    },
    expire: async () => 1,
    del: async (key) => Number(counters.delete(key)),
  },
});

const auth = await load("middleware/authMiddleware.js");

const email = "asha@example.com";
let logged;

beforeEach(() => {
  counters.clear();
  user = { id: 1, name: "Asha", email, password: "hash", isVerified: false };
  logged = [];
  for (const method of ["log", "error"]) {
    mock.method(console, method, (...args) => logged.push(args.join(" ")));
  }
});

afterEach(() => {
  mock.restoreAll();
  delete process.env.NODE_ENV;
});

const wrong = (code) => (code === "123456" ? "654321" : "123456");

test("the right signup code verifies the account", async () => {
  await call(auth.resendOtp, { body: { email } });
  assert.match(user.otpCode, /^\d{6}$/);

  const res = await call(auth.verifyOtp, {
    body: { email, code: user.otpCode },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(user.isVerified, true);
  assert.ok(res.cookies.token);
});

test("signup: five wrong guesses block the code until a new one is sent", async () => {
  await call(auth.resendOtp, { body: { email } });
  const code = user.otpCode;
  for (let i = 0; i < 5; i++) {
    const res = await call(auth.verifyOtp, {
      body: { email, code: wrong(code) },
    });
    assert.equal(res.statusCode, 400);
  }

  const blocked = await call(auth.verifyOtp, { body: { email, code } });
  assert.equal(blocked.statusCode, 429);
  assert.equal(user.isVerified, false);

  await call(auth.resendOtp, { body: { email } });
  const retry = await call(auth.verifyOtp, {
    body: { email, code: user.otpCode },
  });
  assert.equal(retry.statusCode, 200);
});

test("reset: five wrong guesses protect the password", async () => {
  await call(auth.forgotPassword, { body: { email } });
  const code = user.resetOtpCode;
  const reset = (guess) =>
    call(auth.resetPassword, {
      body: { email, code: guess, newPassword: "new-password" },
    });

  for (let i = 0; i < 5; i++) {
    assert.equal((await reset(wrong(code))).statusCode, 400);
  }
  assert.equal((await reset(code)).statusCode, 429);
  assert.equal(user.password, "hash");

  await call(auth.forgotPassword, { body: { email } });
  assert.equal((await reset(user.resetOtpCode)).statusCode, 200);
  assert.notEqual(user.password, "hash");
});

test("codes are never written to production logs", async () => {
  process.env.NODE_ENV = "production";
  await call(auth.resendOtp, { body: { email } });
  assert.ok(logged.length > 0);
  assert.ok(!logged.join("\n").includes(user.otpCode));
});

test("codes are shown in the console during development", async () => {
  await call(auth.resendOtp, { body: { email } });
  assert.ok(logged.join("\n").includes(user.otpCode));
});

const googleSignIn = async () => {
  const replies = [
    { access_token: "t" },
    { sub: "google-1", name: "Asha", email },
  ];
  mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => replies.shift(),
  }));
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: "id",
    GOOGLE_CLIENT_SECRET: "secret",
    BACKEND_URL: "http://localhost",
  });
  const res = { cookie() {}, send() {}, status: () => res, json() {} };
  await auth.googleAuthCallback({ query: { code: "c" } }, res);
};

test("Google sign-in drops a password from an unverified signup", async () => {
  await googleSignIn();
  assert.equal(user.isVerified, true);
  assert.equal(user.password, null);
});

test("Google sign-in keeps the password of a verified account", async () => {
  user.isVerified = true;
  await googleSignIn();
  assert.equal(user.googleId, "google-1");
  assert.equal(user.password, "hash");
});
