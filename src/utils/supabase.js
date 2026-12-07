import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://unwonvkemmmtdsinhcnn.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVud29udmtlbW1tdGRzaW5oY25uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI5OTM0OTksImV4cCI6MjA5ODU2OTQ5OX0.gcSqvGPgeKuE-_ROmua9yaNZNHmzB0jtqtXhdorUF04";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// All educational data now crosses a server authorization boundary. Finance never lives in this payload.
const sessions = () => {
  try {
    return JSON.parse(localStorage.getItem("rsa_group_sessions") || "{}");
  } catch {
    return {};
  }
};
async function api(path, body) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const response = await fetch("/api/education" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: "Bearer " + session.access_token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Saqlashda xatolik.");
  return result;
}
const safe = async (fn, fallback) => {
  try {
    return await fn();
  } catch (e) {
    console.error("[Data]", e.message);
    return fallback;
  }
};
const staff = () => localStorage.getItem("rsa_role") !== "student";
export const loadFromSupabase = async (teacherId) =>
  safe(async () => {
    if (staff()) {
      const data = await api("/data?ids=" + encodeURIComponent(teacherId));
      return (
        data[teacherId] || {
          groups: [],
          students: [],
          transactions: [],
          attendance: [],
        }
      );
    }
    const linked = JSON.parse(
      localStorage.getItem("rsa_student_groups") || "[]",
    );
    const entries = Object.values(sessions()).filter(
      (s) =>
        s.teacherId === teacherId &&
        linked.some(
          (g) =>
            g.teacherId === s.teacherId &&
            String(g.groupId) === String(s.groupId),
        ),
    );
    if (!entries.length) throw new Error("Guruhga qayta kiring.");
    const rows = await Promise.all(
      entries.map((s) => api("/student-data", { token: s.token })),
    );
    const result = { ...rows[0] };
    for (const key of [
      "groups",
      "students",
      "transactions",
      "attendance",
      "extraLessons",
    ]) {
      const unique = new Map();
      for (const row of rows)
        for (const item of row[key] || [])
          unique.set(item.id || JSON.stringify(item), item);
      result[key] = [...unique.values()];
    }
    return result;
  }, null);
export const loadAllTeachersFromSupabase = async (teacherIds) =>
  safe(async () => {
    if (staff())
      return api(
        "/data?ids=" + encodeURIComponent((teacherIds || []).join(",")),
      );
    const rows = await Promise.all(
      (teacherIds || []).map((id) => loadFromSupabase(id)),
    );
    if (rows.some((r) => !r)) return null;
    return Object.fromEntries(teacherIds.map((id, i) => [id, rows[i]]));
  }, null);
export const saveToSupabase = (teacherId, data, isExplicitReset = false) =>
  safe(
    () => api("/save", { teacherId, data, explicitReset: isExplicitReset }),
    false,
  );
export const verifyGroupPassword = (password) =>
  safe(async () => {
    const result = await api("/student-login", { password });
    const all = sessions();
    all[result.teacherId + ":" + result.groupId] = {
      teacherId: result.teacherId,
      groupId: result.groupId,
      token: result.token,
    };
    localStorage.setItem("rsa_group_sessions", JSON.stringify(all));
    return result;
  }, null);
export const getGroupPasswordsRegistry = () => safe(() => api("/registry"), {});
export const registerGroupPassword = (password, teacherId, groupId) =>
  safe(
    () =>
      api("/registry", { action: "register", password, teacherId, groupId }),
    false,
  );
export const deregisterGroupPassword = async (password) => {
  const registry = await getGroupPasswordsRegistry();
  const row = registry[password];
  return row
    ? safe(
        () =>
          api("/registry", {
            action: "delete",
            password,
            teacherId: row.teacherId,
          }),
        false,
      )
    : false;
};
export const deregisterTeacherGroupPasswords = (teacherId) =>
  safe(() => api("/registry", { action: "clear", teacherId }), false);
export const syncTeacherGroupPasswords = (teacherId, groups) =>
  teacherId === "admin"
    ? Promise.resolve(true)
    : safe(
        () => api("/registry", { action: "sync", teacherId, groups }),
        false,
      );
export const loadSnapshotsFromSupabase = (teacherId) =>
  safe(() => api("/snapshots?teacherId=" + encodeURIComponent(teacherId)), []);
export const saveSnapshotToSupabase = (teacherId, data) =>
  safe(() => api("/snapshots", { teacherId, data }), false);
async function studentAction(teacherId, studentId, action, payload = {}) {
  const all = Object.values(sessions()).filter(
    (s) => s.teacherId === teacherId,
  );
  let last;
  for (const entry of all) {
    try {
      return await api("/student-action", {
        token: entry.token,
        studentId,
        action,
        currentPin: localStorage.getItem(
          "rsa_pinned_student_pin_" + entry.groupId,
        ),
        ...payload,
      });
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error("Guruhga qayta kiring.");
}
export const updateStudentAvatarInSupabase = (
  teacherId,
  studentId,
  avatarKey,
) =>
  safe(
    () => studentAction(teacherId, studentId, "avatar", { avatarKey }),
    false,
  );
export const recordStudentAvatarPurchaseInSupabase = (
  teacherId,
  studentId,
  avatarKey,
) =>
  safe(
    () => studentAction(teacherId, studentId, "purchase", { avatarKey }),
    false,
  );
export const setStudentPinInSupabase = (
  teacherId,
  studentId,
  pin,
  _studentName,
  deviceId,
) =>
  safe(
    () => studentAction(teacherId, studentId, "pin", { pin, deviceId }),
    false,
  );
export const resetStudentPinInSupabase = (teacherId, studentId) =>
  safe(
    () =>
      staff()
        ? api("/staff-student", { teacherId, studentId, action: "reset" })
        : studentAction(teacherId, studentId, "reset"),
    false,
  );
export const claimStudentDeviceInSupabase = async () => true;
export const clearStudentDeviceBindingInSupabase = resetStudentPinInSupabase;

export async function createStudentBillingSession(groupId, teacherId, studentId, pin) {
  const entry = Object.values(sessions()).find(s => String(s.groupId) === String(groupId) && (!teacherId || s.teacherId === teacherId));
  if (!entry) throw new Error('Guruhga qayta kiring.');
  return api('/student-billing-session', { token: entry.token, studentId, pin });
}
export const loadStudentBilling = token => api('/student-billing', { token });
