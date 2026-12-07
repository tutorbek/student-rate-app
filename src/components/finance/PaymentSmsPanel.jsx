import React, { useCallback, useEffect, useRef, useState } from "react";
import { financeApi } from "../../utils/finance";
import "./PaymentSmsPanel.css";

const categories = {
  upcoming: "3 kun ichida",
  today: "Bugun",
  overdue: "Kechikkan",
  history: "Yuborish tarixi",
};
const states = {
  draft: "Tayyor",
  sending: "Yuborilmoqda",
  accepted: "Qabul qilindi",
  delivered: "Yetkazildi",
  failed: "Xato",
  unknown: "Natija noma’lum",
  skipped: "O‘tkazib yuborildi",
};
const post = (path, body = {}) =>
  financeApi("/sms" + path, { method: "POST", body: JSON.stringify(body) });
export default function PaymentSmsPanel({ onBack }) {
  const [category, setCategory] = useState("upcoming"),
    [data, setData] = useState(null),
    [selected, setSelected] = useState([]);
  const [batch, setBatch] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false);
  const dialog = useRef(null),
    running = useRef(false),
    alive = useRef(true),
    generation = useRef(0),
    previewAttempt = useRef(null),
    working = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      running.current = false;
    };
  }, []);
  const load = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError("");
    setSelected([]);
    setData(null);
    previewAttempt.current = null;
    try {
      const result = await financeApi(
        "/sms/" +
          (category === "history"
            ? "history"
            : "candidates?category=" + category),
      );
      if (alive.current && request === generation.current) setData(result);
    } catch (e) {
      if (alive.current && request === generation.current) setError(e.message);
    } finally {
      if (alive.current && request === generation.current) setLoading(false);
    }
  }, [category]);
  useEffect(() => {
    load();
  }, [load]);
  const batchId = batch?.id;
  useEffect(() => {
    if (batchId && dialog.current && !dialog.current.open) {
      const previous = document.activeElement;
      dialog.current.showModal();
      dialog.current
        .querySelector("#sms-preview-title")
        ?.focus({ preventScroll: true });
      dialog.current.scrollTop = 0;
      return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
    }
  }, [batchId]);
  const updateBatch = (value) => {
    if (alive.current) setBatch(value);
  };
  async function preview() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    const selections = data.rows
      .filter((row) => selected.includes(row.studentKey))
      .map(({ studentKey, fingerprint }) => ({ studentKey, fingerprint }));
    const signature = JSON.stringify({ category, selections });
    if (previewAttempt.current?.signature !== signature)
      previewAttempt.current = { signature, key: crypto.randomUUID() };
    try {
      updateBatch(
        await post("/preview", {
          key: previewAttempt.current.key,
          category,
          selections,
        }),
      );
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function send() {
    if (working.current) return;
    working.current = true;
    running.current = true;
    setBusy(true);
    setError("");
    let current = batch;
    try {
      while (
        running.current &&
        alive.current &&
        current.items.some((item) => item.status === "draft")
      ) {
        current = await post("/batches/" + current.id + "/send", {
          confirmed: true,
        });
        updateBatch(current);
      }
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      running.current = false;
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function refreshBatch(provider = false) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      updateBatch(
        provider
          ? await post("/batches/" + batch.id + "/status")
          : await financeApi("/sms/batches/" + batch.id),
      );
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const selectable = (data?.rows || []).filter((row) => !row.reason);
  const pending = batch?.items.some((item) => item.status === "draft");
  return (
    <section
      className="simple-finance sms-workspace"
      aria-label="SMS eslatmalar"
    >
      <header className="sf-header">
        <div>
          <h1>SMS eslatmalar</h1>
          <p>Ota-onaga, raqami bo‘lmasa o‘quvchiga</p>
        </div>
        <button type="button" disabled={busy} onClick={onBack}>
          Moliyaga qaytish
        </button>
      </header>
      {!batch && error && <p role="alert">{error}</p>}
      <nav className="sf-tabs" aria-label="SMS ro‘yxatlari">
        {Object.entries(categories).map(([key, label]) => (
          <button
            type="button"
            key={key}
            disabled={busy}
            aria-pressed={category === key}
            onClick={() => setCategory(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="sms-controls">
        <button type="button" disabled={busy || loading} onClick={load}>
          Yangilash
        </button>
        {category !== "history" && (
          <button
            type="button"
            disabled={!selected.length || busy || loading}
            onClick={preview}
          >
            SMSni ko‘rish ({selected.length})
          </button>
        )}
      </div>
      {data?.reason && (
        <p className="sms-setup" role="status">
          {data.reason} Ro‘yxat va matnni ko‘rishingiz mumkin.
        </p>
      )}
      {loading && <p role="status">Yuklanmoqda…</p>}
      {category !== "history" && data?.rows && (
        <>
          {!!selectable.length && (
            <label className="sms-select-all">
              <input
                type="checkbox"
                checked={selectable
                  .slice(0, 100)
                  .every((row) => selected.includes(row.studentKey))}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? selectable.slice(0, 100).map((row) => row.studentKey)
                      : [],
                  )
                }
              />
              Barchasini tanlash (100 tagacha)
            </label>
          )}
          <ul className="sms-candidates">
            {data.rows.map((row) => (
              <li key={row.studentKey}>
                <label className="sms-candidate">
                  <input
                    type="checkbox"
                    disabled={
                      !!row.reason ||
                      busy ||
                      (!selected.includes(row.studentKey) &&
                        selected.length >= 100)
                    }
                    checked={selected.includes(row.studentKey)}
                    onChange={(e) => {
                      previewAttempt.current = null;
                      setSelected((current) =>
                        e.target.checked
                          ? [...current, row.studentKey]
                          : current.filter((key) => key !== row.studentKey),
                      );
                    }}
                  />
                  <span>
                    <strong>{row.studentName}</strong>
                    <span>
                      {row.groupName} · {row.dueDate.split("-").reverse().join(".")}
                    </span>
                    {row.reason && <span>{row.reason}</span>}
                  </span>
                  <span className="sms-recipient">
                    {row.recipient === "parent"
                      ? "Ota-ona"
                      : row.recipient === "student"
                        ? "O‘quvchi"
                        : "Raqam yo‘q"}
                    <span>{row.phone ? "+" + row.phone : "—"}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {!data.rows.length && <p>Bu ro‘yxatda o‘quvchilar yo‘q.</p>}
        </>
      )}
      {category === "history" && data?.batches && (
        <div className="sms-history">
          {data.batches.map((item) => (
            <div key={item.id}>
              <span>
                {new Date(item.createdAt).toLocaleString("uz-UZ", {
                  timeZone: "Asia/Tashkent",
                })}{" "}
                · {categories[item.category]}
              </span>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setBatch(item);
                }}
              >
                {item.items.some((m) => m.status === "draft")
                  ? "Ko‘rish / davom ettirish"
                  : "Natijalarni ko‘rish"}
              </button>
            </div>
          ))}
          {!data.batches.length && <p>Hali SMS yuborilmagan.</p>}
        </div>
      )}
      {batch && (
        <dialog
          ref={dialog}
          className="sf-dialog sms-preview"
          aria-labelledby="sms-preview-title"
          onCancel={(e) => {
            if (busy) e.preventDefault();
            else {
              setBatch(null);
              load();
            }
          }}
        >
          <h2 id="sms-preview-title" tabIndex={-1}>
            {batch.confirmedAt ? "SMS natijalari" : "SMSni tasdiqlash"}
          </h2>
          <p>Raqam va matnni tekshiring. SMS yuborish pullik.</p>
          {!batch.ready && (
            <p role="status">
              {batch.setupReason || "Haqiqiy SMS yuborish o‘chirilgan."}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="sms-preview-content">
          <ul className="sms-preview-items">
            {batch.items.map((item) => (
              <li key={item.id}>
                <strong>{item.studentName}</strong>
                <span>
                  {item.recipient === "parent" ? "Ota-ona" : "O‘quvchi"}: +
                  {item.phone}
                </span>
                <p>{item.text}</p>
                <span>
                  {item.parts} SMS qismi · {states[item.status] || item.status}
                </span>
                {(item.reason || item.statusError) && (
                  <p>{item.reason || item.statusError}</p>
                )}
              </li>
            ))}
          </ul>
          {busy && <p role="status">Joriy so‘rov tugashi kutilmoqda…</p>}
          </div>
          <div className="sf-dialog-actions sms-actions">
            {busy && !running.current ? (
              <button type="button" disabled>
                Kutilmoqda…
              </button>
            ) : busy ? (
              <button
                type="button"
                onClick={() => {
                  running.current = false;
                }}
              >
                Yuborishni to‘xtatish
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setBatch(null);
                    load();
                  }}
                >
                  Yopish
                </button>
                <button type="button" onClick={() => refreshBatch(false)}>
                  Natijani yangilash
                </button>
                {batch.items.some(
                  (item) =>
                    item.providerId &&
                    ["accepted", "unknown"].includes(item.status),
                ) && (
                  <button type="button" onClick={() => refreshBatch(true)}>
                    Yetkazilishni tekshirish
                  </button>
                )}
                {pending && (
                  <button type="button" disabled={!batch.ready} onClick={send}>
                    {batch.confirmedAt
                      ? "Davom ettirish"
                      : "Tasdiqlash va yuborish"}
                  </button>
                )}
              </>
            )}
          </div>
        </dialog>
      )}
    </section>
  );
}
