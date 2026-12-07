import { deliveryStatus } from "./sms-domain.js";

export class SmsProviderError extends Error {
  constructor(message, outcome = "failed") {
    super(message);
    this.outcome = outcome;
  }
}
export function createEskizProvider({
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const email = env.ESKIZ_EMAIL,
    password = env.ESKIZ_PASSWORD,
    sender = env.ESKIZ_FROM;
  const configured = Boolean(email && password && sender);
  const ready =
    configured &&
    env.SMS_ENABLED === "true" &&
    env.SMS_TEMPLATES_APPROVED === "true";
  let token,
    expires = 0,
    pendingLogin;
  const http = async (path, options, sending = false) => {
    let response;
    try {
      response = await fetchImpl("https://notify.eskiz.uz/api" + path, {
        ...options,
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
    } catch {
      throw new SmsProviderError(
        sending
          ? "Eskiz javobi olinmadi. Qayta yubormang; natijani tekshiring."
          : "Eskizga ulanib bo‘lmadi.",
        sending ? "unknown" : "failed",
      );
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw new SmsProviderError(
        "Eskiz javobini tekshirib bo‘lmadi.",
        sending ? "unknown" : "failed",
      );
    }
    return { response, body };
  };
  const login = async () => {
    if (token && Date.now() < expires) return token;
    if (!pendingLogin)
      pendingLogin = (async () => {
        const form = new FormData();
        form.set("email", email);
        form.set("password", password);
        const { response, body } = await http("/auth/login", {
          method: "POST",
          body: form,
        });
        if (!response.ok || !body.data?.token)
          throw new SmsProviderError(
            "Eskiz SMS-shlyuz login va parolini tekshiring.",
          );
        token = body.data.token;
        expires = Date.now() + 28 * 86400000;
        return token;
      })().finally(() => {
        pendingLogin = null;
      });
    return pendingLogin;
  };
  const authorized = async (path, options, sending = false) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const bearer = await login();
      const result = await http(
        path,
        { ...options, headers: { Authorization: "Bearer " + bearer } },
        sending,
      );
      if (result.response.status === 401 && attempt === 0) {
        token = null;
        expires = 0;
        continue;
      }
      if (!result.response.ok)
        throw new SmsProviderError(
          result.response.status === 429
            ? "Eskiz so‘rovlar chegarasiga yetildi."
            : "Eskiz so‘rovni qabul qilmadi. Hisob balansi, yuboruvchi va shablonni tekshiring.",
          sending && result.response.status >= 500 ? "unknown" : "failed",
        );
      return result.body;
    }
  };
  return {
    ready,
    sender: sender || null,
    reason: !configured
      ? "Eskiz SMS-shlyuz hisobi sozlanmagan."
      : env.SMS_TEMPLATES_APPROVED !== "true"
        ? "Eskizda SMS shablonlari tasdiqlanishi kerak."
        : !ready
          ? "Haqiqiy SMS yuborish o‘chirilgan."
          : null,
    async send(message) {
      if (!ready)
        throw new SmsProviderError("Haqiqiy SMS yuborish o‘chirilgan.");
      const form = new FormData();
      form.set("mobile_phone", message.phone);
      form.set("message", message.text);
      form.set("from", sender);
      const body = await authorized(
        "/message/sms/send",
        { method: "POST", body: form },
        true,
      );
      if (
        !body.id ||
        !["waiting", "success"].includes(String(body.status).toLowerCase())
      )
        throw new SmsProviderError(
          "Eskiz yuborish natijasi noma’lum. Qayta yubormang.",
          "unknown",
        );
      return { providerId: String(body.id), status: "accepted" };
    },
    async status(id) {
      if (!configured) throw new SmsProviderError("Eskiz hisobi sozlanmagan.");
      const body = await authorized(
        "/message/sms/status_by_id/" + encodeURIComponent(id),
        { method: "GET" },
      );
      return {
        status: deliveryStatus(body.data?.status),
        providerStatus: String(body.data?.status || "UNKNOWN").slice(0, 40),
      };
    },
  };
}
