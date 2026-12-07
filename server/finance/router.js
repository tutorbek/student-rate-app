import { createSmsRouter } from "./sms.js";
import { Router } from "express";
import { FinanceError, teacherView, report } from "./domain.js";
import { readSnapshot, readBillingSnapshot, runCommand } from "./repository.js";

export function createFinanceRouter({ pool, auth, smsProvider, smsNow }) {
  const router = Router();
  router.use(async (req, res, next) => {
    if (!pool)
      return res.status(503).json({
        error: "Moliya bazasi sozlanmagan. Administratorga murojaat qiling.",
      });
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token)
      return res.status(401).json({ error: "Shaxsiy hisobga kiring." });
    try {
      const { data, error } = await auth.getUser(token);
      if (error || !data.user)
        return res
          .status(401)
          .json({ error: "Sessiya tugagan. Qayta kiring." });
      req.financeUser = data.user.id;
      req.financeName = data.user.email || null;
      next();
    } catch {
      res.status(401).json({ error: "Sessiyani tekshirib bo‘lmadi." });
    }
  });
  router.use(
    "/sms",
    createSmsRouter({ pool, provider: smsProvider, now: smsNow }),
  );
  router.get("/session", async (req, res, next) => {
    try {
      const { actor, state } = await readSnapshot(pool, req.financeUser);
      res.json({
        ...actor,
        legacyTeacherId:
          actor.role === "teacher"
            ? state.teachers.find((t) => t.id === actor.teacherId)?.legacyId
            : null,
      });
    } catch (e) {
      next(e);
    }
  });
  router.get("/billing", async (req, res, next) => {
    try {
      res
        .set("Cache-Control", "no-store")
        .json(await readBillingSnapshot(pool, req.financeUser));
    } catch (e) {
      next(e);
    }
  });
  router.get("/state", async (req, res, next) => {
    try {
      const { actor, state, revision } = await readSnapshot(
        pool,
        req.financeUser,
      );
      const visible =
        actor.role === "admin" ? state : teacherView(state, actor.teacherId);
      res.set("Cache-Control", "no-store").json({
        actor,
        revision,
        state: visible,
        asOf: new Date().toISOString(),
      });
    } catch (e) {
      next(e);
    }
  });
  router.get("/reports/:month", async (req, res, next) => {
    try {
      const { actor, state } = await readSnapshot(pool, req.financeUser);
      if (actor.role !== "admin") throw new FinanceError("Ruxsat yo‘q.", 403);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(req.params.month))
        throw new FinanceError("Oy noto‘g‘ri.");
      res.json(report(state, req.params.month));
    } catch (e) {
      next(e);
    }
  });
  router.post("/commands", async (req, res, next) => {
    try {
      res.json(
        await runCommand(pool, req.financeUser, req.body, req.financeName),
      );
    } catch (e) {
      next(e);
    }
  });
  router.use((error, req, res, _next) => {
    const status = error instanceof FinanceError ? error.status : 503;
    if (!(error instanceof FinanceError))
      console.error("[Finance]", error.code || error.name);
    res.status(status).json({
      error:
        error instanceof FinanceError
          ? error.message
          : "Moliya xizmatida xatolik. Amal natijasini yangilab tekshiring.",
    });
  });
  return router;
}
