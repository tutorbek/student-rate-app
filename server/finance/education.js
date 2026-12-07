import { Router } from "express";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { membership, readBillingSnapshot } from "./repository.js";
import { FinanceError } from "./domain.js";
import {
  AVATAR_GALLERY_IMAGES,
  getAvatarGalleryPrice,
} from "../../src/utils/avatarGallery.js";
const keys = [
  "groups",
  "students",
  "transactions",
  "quickTags",
  "attendance",
  "teacherProfile",
  "extraLessons",
  "rewards",
  "leads",
];
export const cleanStaff = (data) => {
  const result = Object.fromEntries(
    keys.filter((k) => data[k] !== undefined).map((k) => [k, data[k]]),
  );
  if (result.teacherProfile) {
    result.teacherProfile = { ...result.teacherProfile };
    delete result.teacherProfile.password;
  }
  return result;
};
export function studentProjection(data, groupId) {
  const groups = (data.groups || [])
    .filter((g) => String(g.id) === groupId && !g.deleted)
    .map(({ password: _password, ...g }) => g);
  if (!groups.length) throw new FinanceError("Guruh topilmadi.", 403);
  const students = (data.students || [])
    .filter((s) => String(s.groupId) === groupId && !s.deleted)
    .map((s) => ({
      hasPin: Boolean(s.pin),
      ...Object.fromEntries(
        [
          "id",
          "name",
          "groupId",
          "emoji",
          "color",
          "pinUpdatedAt",
          "pinResetAt",
          "deviceId",
          "unlockedAvatars",
          "createdAt",
          "joinedGroupAt",
        ]
          .filter((k) => s[k] !== undefined)
          .map((k) => [k, s[k]]),
      ),
    }));
  const ids = new Set(students.map((s) => String(s.id)));
  const teacherProfile = Object.fromEntries(
    [
      "fullName",
      "title",
      "avatar",
      "education",
      "motto",
      "achievements",
      "certificates",
      "social",
    ]
      .filter((k) => data.teacherProfile?.[k] !== undefined)
      .map((k) => [k, data.teacherProfile[k]]),
  );
  return {
    groups,
    students,
    teacherProfile,
    transactions: (data.transactions || []).filter(
      (t) => ids.has(String(t.studentId)) && !t.deleted,
    ),
    attendance: (data.attendance || []).filter(
      (a) => String(a.groupId) === groupId,
    ),
    extraLessons: (data.extraLessons || []).filter(
      (l) => String(l.groupId) === groupId,
    ),
    rewards: {
      ...(data.rewards || { kids: null, teens: null }),
      requests: (data.rewards?.requests || []).filter((r) =>
        ids.has(String(r.studentId)),
      ),
    },
    quickTags: [],
  };
}
export function signGroup(claims, secret) {
  const payload = Buffer.from(
    JSON.stringify({ ...claims, expires: Date.now() + 7 * 86400000 }),
  ).toString("base64url");
  return (
    payload +
    "." +
    createHmac("sha256", secret).update(payload).digest("base64url")
  );
}
export function verifyGroup(token, secret) {
  if (!secret || secret.length < 32)
    throw new FinanceError("O‘quvchi sessiya xizmati sozlanmagan.", 503);
  const [body, signature] = String(token || "").split(".");
  const expected = createHmac("sha256", secret)
    .update(body || "")
    .digest("base64url");
  if (
    !signature ||
    signature.length !== expected.length ||
    !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  )
    throw new FinanceError("Guruhga qayta kiring.", 401);
  let claims;
  try {
    claims = JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    throw new FinanceError("Sessiya noto‘g‘ri.", 401);
  }
  if (!Number.isFinite(claims.expires) || claims.expires < Date.now())
    throw new FinanceError("Guruhga qayta kiring.", 401);
  return claims;
}
export function createEducationRouter({ pool, auth, secret }) {
  const router = Router();
  const wrap = (fn) => async (req, res, next) => {
    try {
      if (!pool) throw new FinanceError("Baza sozlanmagan.", 503);
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
  const actorFor = async (req, client) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new FinanceError("Shaxsiy hisobga kiring.", 401);
    const { data, error } = await auth.getUser(token);
    if (error || !data.user) throw new FinanceError("Sessiya tugagan.", 401);
    const actor = await membership(client, data.user.id);
    if (actor.role === "teacher") {
      const r = await client.query(
        "SELECT data FROM finance.teachers WHERE id=$1",
        [actor.teacherId],
      );
      actor.legacyId = r.rows[0]?.data.legacyId;
    }
    return actor;
  };
  const permit = (actor, id) => {
    if (actor.role !== "admin" && actor.legacyId !== id)
      throw new FinanceError("Ruxsat yo‘q.", 403);
  };
  router.post(
    "/student-login",
    wrap(async (req, res) => {
      if (!secret || secret.length < 32)
        throw new FinanceError("O‘quvchi sessiya xizmati sozlanmagan.", 503);
      const password = String(req.body.password || "")
        .trim()
        .toLowerCase();
      if (!password || password.length > 100)
        throw new FinanceError("Guruh paroli noto‘g‘ri.");
      const { rows } = await pool.query(
        "SELECT teacher_id,group_id FROM public.group_passwords WHERE password=$1",
        [password],
      );
      const row = rows[0];
      if (!row) throw new FinanceError("Guruh topilmadi.", 401);
      const data = (
        await pool.query(
          "SELECT data FROM public.appdata WHERE teacher_id=$1",
          [row.teacher_id],
        )
      ).rows[0]?.data;
      if (!data) throw new FinanceError("Guruh topilmadi.", 401);
      const teacherData = studentProjection(data, String(row.group_id)),
        group = teacherData.groups[0];
      res.json({
        teacherId: row.teacher_id,
        groupId: row.group_id,
        groupName: group.name,
        group,
        teacherData,
        token: signGroup(
          { teacherId: row.teacher_id, groupId: String(row.group_id) },
          secret,
        ),
      });
    }),
  );
  const pinAttempts = new Map();
  const pinStamp = (student) =>
    createHmac("sha256", secret)
      .update(
        JSON.stringify([student.pin, student.pinUpdatedAt, student.pinResetAt]),
      )
      .digest("hex");
  const billingStudent = async (claims) => {
    const data = (
      await pool.query("SELECT data FROM public.appdata WHERE teacher_id=$1", [
        claims.teacherId,
      ])
    ).rows[0]?.data;
    const group = data?.groups?.find(
      (g) => String(g.id) === claims.groupId && !g.deleted,
    );
    const student = data?.students?.find(
      (s) =>
        String(s.id) === claims.studentId &&
        String(s.groupId) === claims.groupId &&
        !s.deleted,
    );
    if (!group || !student) throw new FinanceError("O‘quvchi topilmadi.", 403);
    return student;
  };
  router.post(
    "/student-billing-session",
    wrap(async (req, res) => {
      const group = verifyGroup(req.body.token, secret);
      const claims = {
        teacherId: group.teacherId,
        groupId: group.groupId,
        studentId: String(req.body.studentId || ""),
      };
      const student = await billingStudent(claims);
      const key = JSON.stringify([
        claims.teacherId,
        claims.groupId,
        claims.studentId,
      ]);
      const now = Date.now();
      for (const [k, v] of pinAttempts)
        if (v.until <= now) pinAttempts.delete(k);
      const attempt = pinAttempts.get(key) || {
        count: 0,
        until: now + 15 * 60 * 1000,
      };
      if (attempt.count >= 5)
        throw new FinanceError(
          "PIN urinishlari tugadi. 15 daqiqadan so‘ng qayta urinib ko‘ring.",
          429,
        );
      if (
        !student.pin ||
        String(student.pin).padStart(4, "0") !== String(req.body.pin || "")
      ) {
        attempt.count++;
        pinAttempts.set(key, attempt);
        throw new FinanceError("PIN-kodni tekshiring.", 403);
      }
      pinAttempts.delete(key);
      res
        .set("Cache-Control", "no-store")
        .json({
          token: signGroup(
            { ...claims, purpose: "billing", stamp: pinStamp(student) },
            secret,
          ),
        });
    }),
  );
  router.post(
    "/student-billing",
    wrap(async (req, res) => {
      const claims = verifyGroup(req.body.token, secret);
      if (claims.purpose !== "billing" || !claims.studentId)
        throw new FinanceError("Profilga PIN bilan qayta kiring.", 403);
      const student = await billingStudent(claims);
      if (!student.pin || claims.stamp !== pinStamp(student))
        throw new FinanceError("Profilga PIN bilan qayta kiring.", 403);
      let snapshot;
      try {
        snapshot = await readBillingSnapshot(pool, null, claims);
      } catch (e) {
        if (e.status !== 404) throw e;
        snapshot = { state: { rows: [] } };
      }
      res
        .set("Cache-Control", "no-store")
        .json({
          rows: snapshot.state.rows.map(
            ({ id, configured, dueDate, nextDueDate, paid }) => ({
              id,
              configured,
              dueDate,
              nextDueDate,
              paid,
            }),
          ),
        });
    }),
  );
  router.post(
    "/student-data",
    wrap(async (req, res) => {
      const claims = verifyGroup(req.body.token, secret);
      const data = (
        await pool.query(
          "SELECT data FROM public.appdata WHERE teacher_id=$1",
          [claims.teacherId],
        )
      ).rows[0]?.data;
      if (!data) throw new FinanceError("Guruh topilmadi.", 404);
      res.json(studentProjection(data, claims.groupId));
    }),
  );
  router.post(
    "/student-action",
    wrap(async (req, res) => {
      const claims = verifyGroup(req.body.token, secret),
        client = await pool.connect();
      try {
        await client.query("BEGIN");
        const data = (
          await client.query(
            "SELECT data FROM public.appdata WHERE teacher_id=$1 FOR UPDATE",
            [claims.teacherId],
          )
        ).rows[0]?.data;
        studentProjection(data, claims.groupId);
        const student = (data.students || []).find(
          (s) =>
            String(s.id) === String(req.body.studentId) &&
            String(s.groupId) === claims.groupId &&
            !s.deleted,
        );
        if (!student) throw new FinanceError("O‘quvchi topilmadi.", 404);
        if (student.pin && String(student.pin) !== String(req.body.currentPin))
          throw new FinanceError("PIN tasdiqlanishi kerak.", 403);
        let result = true;
        const p = req.body;
        if (p.action === "pin") {
          if (!/^\d{4}$/.test(p.pin || ""))
            throw new FinanceError("PIN 4 raqamdan iborat bo‘lsin.");
          student.pin = p.pin;
          student.pinUpdatedAt = new Date().toISOString();
          student.deviceId = String(p.deviceId || "");
          delete student.pinResetAt;
        } else if (p.action === "reset") {
          delete student.pin;
          delete student.deviceId;
          student.pinResetAt = new Date().toISOString();
        } else if (p.action === "avatar" || p.action === "purchase") {
          const index = AVATAR_GALLERY_IMAGES.findIndex(
            (a) =>
              a.id === p.avatarKey ||
              a.path === p.avatarKey ||
              a.localPath === p.avatarKey ||
              a.cdnPath === p.avatarKey ||
              a.legacyPath === p.avatarKey,
          );
          const custom =
            /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
              p.avatarKey || "",
            ) && p.avatarKey.length <= 3000000;
          if (index < 0 && (!custom || p.action !== "avatar"))
            throw new FinanceError("Avatar topilmadi.");
          const price = getAvatarGalleryPrice(index),
            unlocked = student.unlockedAvatars || [];
          if (price > 0 && !unlocked.includes(p.avatarKey)) {
            if (p.action !== "purchase")
              throw new FinanceError("Avatar hali ochilmagan.");
            const points = (data.transactions || [])
              .filter(
                (t) => String(t.studentId) === String(student.id) && !t.deleted,
              )
              .reduce((n, t) => n + Number(t.amount || 0), 0);
            if (points < price) throw new FinanceError("Like yetarli emas.");
            const newTx = {
              id: randomUUID(),
              studentId: student.id,
              amount: -price,
              comment: "Avatar ochildi",
              timestamp: new Date().toISOString(),
            };
            data.transactions = [...(data.transactions || []), newTx];
            student.unlockedAvatars = [...unlocked, p.avatarKey];
            result = { success: true, newTx };
          }
          student.emoji = p.avatarKey;
        } else throw new FinanceError("Amal noto‘g‘ri.");
        await client.query(
          "UPDATE public.appdata SET data=$1::jsonb WHERE teacher_id=$2",
          [JSON.stringify(data), claims.teacherId],
        );
        await client.query("COMMIT");
        res.json(result);
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }),
  );
  router.get(
    "/data",
    wrap(async (req, res) => {
      const client = await pool.connect();
      try {
        const actor = await actorFor(req, client);
        const ids = String(req.query.ids || "")
          .split(",")
          .filter(Boolean);
        ids.forEach((id) => permit(actor, id));
        const { rows } = await client.query(
          "SELECT teacher_id,data FROM public.appdata WHERE teacher_id=ANY($1::text[])",
          [ids],
        );
        res.json(
          Object.fromEntries(
            rows.map((r) => [r.teacher_id, cleanStaff(r.data)]),
          ),
        );
      } finally {
        client.release();
      }
    }),
  );
  router.post(
    "/save",
    wrap(async (req, res) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const actor = await actorFor(req, client),
          id = String(req.body.teacherId);
        permit(actor, id);
        const old =
          (
            await client.query(
              "SELECT data FROM public.appdata WHERE teacher_id=$1 FOR UPDATE",
              [id],
            )
          ).rows[0]?.data || {};
        const incoming = cleanStaff(req.body.data || {});
        if (
          id !== "admin" &&
          !incoming.groups?.length &&
          !incoming.students?.length &&
          !req.body.explicitReset
        )
          throw new FinanceError("Bo‘sh bazani tasdiqsiz saqlab bo‘lmaydi.");
        const data = { ...old, ...incoming };
        if (old.payments) data.payments = old.payments; // Finance is immutable through legacy saves/imports.
        await client.query(
          "INSERT INTO public.appdata(teacher_id,data) VALUES($1,$2::jsonb) ON CONFLICT(teacher_id) DO UPDATE SET data=EXCLUDED.data",
          [id, JSON.stringify(data)],
        );
        await client.query("COMMIT");
        res.json(true);
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }),
  );
  router.get(
    "/registry",
    wrap(async (req, res) => {
      const client = await pool.connect();
      try {
        const actor = await actorFor(req, client);
        const { rows } = await client.query(
          "SELECT password,teacher_id,group_id FROM public.group_passwords" +
            (actor.role === "admin" ? "" : " WHERE teacher_id=$1"),
          actor.role === "admin" ? [] : [actor.legacyId],
        );
        res.json(
          Object.fromEntries(
            rows.map((r) => [
              r.password,
              { teacherId: r.teacher_id, groupId: r.group_id },
            ]),
          ),
        );
      } finally {
        client.release();
      }
    }),
  );
  router.post(
    "/registry",
    wrap(async (req, res) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const actor = await actorFor(req, client),
          p = req.body;
        permit(actor, p.teacherId);
        if (p.action === "register") {
          const pwd = String(p.password || "")
            .trim()
            .toLowerCase();
          if (!pwd || pwd.length > 100)
            throw new FinanceError("Parol noto‘g‘ri.");
          const { rows } = await client.query(
            "INSERT INTO public.group_passwords(password,teacher_id,group_id) VALUES($1,$2,$3) ON CONFLICT(password) DO UPDATE SET group_id=EXCLUDED.group_id WHERE group_passwords.teacher_id=EXCLUDED.teacher_id AND group_passwords.group_id=EXCLUDED.group_id RETURNING password",
            [pwd, p.teacherId, String(p.groupId)],
          );
          if (!rows.length) throw new FinanceError("Bu parol band.", 409);
        } else if (p.action === "delete")
          await client.query(
            "DELETE FROM public.group_passwords WHERE teacher_id=$1 AND password=$2",
            [p.teacherId, p.password],
          );
        else if (p.action === "clear")
          await client.query(
            "DELETE FROM public.group_passwords WHERE teacher_id=$1",
            [p.teacherId],
          );
        else if (p.action === "sync") {
          const active = (p.groups || []).filter(
            (g) => !g.deleted && g.password,
          );
          await client.query(
            "DELETE FROM public.group_passwords WHERE teacher_id=$1 AND NOT(password=ANY($2::text[]))",
            [p.teacherId, active.map((g) => g.password)],
          );
          for (const g of active) {
            const r = await client.query(
              "INSERT INTO public.group_passwords(password,teacher_id,group_id) VALUES($1,$2,$3) ON CONFLICT(password) DO UPDATE SET group_id=EXCLUDED.group_id WHERE group_passwords.teacher_id=EXCLUDED.teacher_id RETURNING password",
              [g.password, p.teacherId, String(g.id)],
            );
            if (!r.rows.length)
              throw new FinanceError(
                "Parol boshqa Teacher tomonidan band qilingan.",
                409,
              );
          }
        } else throw new FinanceError("Amal noto‘g‘ri.");
        await client.query("COMMIT");
        res.json(true);
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }),
  );
  router.get(
    "/snapshots",
    wrap(async (req, res) => {
      const client = await pool.connect();
      try {
        const actor = await actorFor(req, client),
          id = String(req.query.teacherId);
        permit(actor, id);
        const { rows } = await client.query(
          "SELECT data,timestamp FROM public.snapshots WHERE teacher_id=$1 ORDER BY timestamp DESC LIMIT 5",
          [id],
        );
        res.json(rows.map((r) => ({ ...r, data: cleanStaff(r.data) })));
      } finally {
        client.release();
      }
    }),
  );
  router.post(
    "/snapshots",
    wrap(async (req, res) => {
      const client = await pool.connect();
      try {
        const actor = await actorFor(req, client);
        permit(actor, req.body.teacherId);
        await client.query(
          "INSERT INTO public.snapshots(teacher_id,data) VALUES($1,$2::jsonb)",
          [req.body.teacherId, JSON.stringify(cleanStaff(req.body.data))],
        );
        res.json(true);
      } finally {
        client.release();
      }
    }),
  );
  router.post(
    "/staff-student",
    wrap(async (req, res) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const actor = await actorFor(req, client),
          p = req.body;
        permit(actor, p.teacherId);
        const data = (
          await client.query(
            "SELECT data FROM public.appdata WHERE teacher_id=$1 FOR UPDATE",
            [p.teacherId],
          )
        ).rows[0]?.data;
        const student = data?.students?.find(
          (s) => String(s.id) === String(p.studentId),
        );
        if (!student) throw new FinanceError("O‘quvchi topilmadi.", 404);
        if (p.action === "reset") {
          delete student.pin;
          delete student.deviceId;
          student.pinResetAt = new Date().toISOString();
        } else throw new FinanceError("Amal noto‘g‘ri.");
        await client.query(
          "UPDATE public.appdata SET data=$1::jsonb WHERE teacher_id=$2",
          [JSON.stringify(data), p.teacherId],
        );
        await client.query("COMMIT");
        res.json(true);
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }),
  );
  router.use((e, req, res, _next) => {
    if (!(e instanceof FinanceError))
      console.error("[Education]", e.code || e.name);
    res.status(e instanceof FinanceError ? e.status : 503).json({
      error:
        e instanceof FinanceError ? e.message : "Ma’lumot xizmatida xatolik.",
    });
  });
  return router;
}
