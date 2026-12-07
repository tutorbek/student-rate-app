import test from "node:test";
import assert from "node:assert/strict";
import { createEskizProvider } from "../../server/finance/eskiz.js";
const env = {
  ESKIZ_EMAIL: "gateway@example.test",
  ESKIZ_PASSWORD: "server-only-secret",
  ESKIZ_FROM: "4546",
  SMS_ENABLED: "true",
  SMS_TEMPLATES_APPROVED: "true",
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const message = { phone: "998901234567", text: "Epchil: to'lov kuni." };
test("Eskiz auth/send/status use the documented API and cache the token", async () => {
  const calls = [];
  const provider = createEskizProvider({
    env,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/auth/login")) {
        assert.equal(options.body.get("password"), env.ESKIZ_PASSWORD);
        return json({ data: { token: "token" } });
      }
      assert.equal(options.headers.Authorization, "Bearer token");
      if (url.endsWith("/send")) {
        assert.equal(options.body.get("mobile_phone"), message.phone);
        assert.equal(options.body.get("from"), "4546");
        assert.equal(options.body.get("message"), message.text);
        return json({ id: "provider-id", status: "waiting" });
      }
      return json({ data: { status: "DELIVERED" } });
    },
  });
  assert.deepEqual(await provider.send(message), {
    providerId: "provider-id",
    status: "accepted",
  });
  assert.equal((await provider.status("provider-id")).status, "delivered");
  assert.equal(calls.filter((c) => c.url.endsWith("/auth/login")).length, 1);
});
test("explicit 401 refreshes auth once, whereas send timeout is never retried", async () => {
  let logins = 0,
    sends = 0;
  const provider = createEskizProvider({
    env,
    fetchImpl: async (url) => {
      if (url.endsWith("/auth/login"))
        return json({ data: { token: "token" + ++logins } });
      sends++;
      return sends === 1
        ? json({ error: "unauthorized" }, 401)
        : json({ id: "id", status: "waiting" });
    },
  });
  await provider.send(message);
  assert.equal(logins, 2);
  assert.equal(sends, 2);
  let attempts = 0;
  const timeout = createEskizProvider({
    env,
    fetchImpl: async (url) => {
      if (url.endsWith("/auth/login"))
        return json({ data: { token: "token" } });
      attempts++;
      throw new Error("timeout with secret");
    },
  });
  await assert.rejects(
    () => timeout.send(message),
    (e) => e.outcome === "unknown" && !e.message.includes("secret"),
  );
  assert.equal(attempts, 1);
});
test("disabled or unapproved accounts cannot send; definitive rejection is safe and redacted", async () => {
  for (const settings of [
    {},
    { ...env, SMS_ENABLED: "false" },
    { ...env, SMS_TEMPLATES_APPROVED: "false" },
  ]) {
    const provider = createEskizProvider({
      env: settings,
      fetchImpl: () => {
        throw new Error("must not call");
      },
    });
    assert.equal(provider.ready, false);
    await assert.rejects(() => provider.send(message), /o‘chirilgan/);
  }
  const provider = createEskizProvider({
    env,
    fetchImpl: async (url) =>
      url.endsWith("/auth/login")
        ? json({ data: { token: "token" } })
        : json({ error: env.ESKIZ_PASSWORD }, 403),
  });
  await assert.rejects(
    () => provider.send(message),
    (e) => e.outcome === "failed" && !e.message.includes(env.ESKIZ_PASSWORD),
  );
});
