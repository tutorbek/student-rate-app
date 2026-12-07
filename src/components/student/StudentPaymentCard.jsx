import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  createStudentBillingSession,
  loadStudentBilling,
} from "../../utils/supabase";
import { localDay } from "../../utils/finance";
import "../finance/FinanceWorkspace.css";

const dateText = (value) => value ? value.split("-").reverse().join(".") : "—";

export default function StudentPaymentCard({ group, student }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsPin, setNeedsPin] = useState(false);
  const generation = useRef(0);
  const verifiedPin = useRef(null);
  const refresh = useCallback(
    async (pin) => {
      const request = ++generation.current;
      setBusy(true);
      setError("");
      setRows(null);
      try {
        const session = await createStudentBillingSession(
          group.id,
          group.teacherId,
          student.id,
          pin,
        );
        const result = await loadStudentBilling(session.token);
        if (request === generation.current) {
          setRows(result.rows);
          setNeedsPin(false);
          verifiedPin.current = pin;
        }
      } catch (e) {
        if (request === generation.current) {
          setError(e.message);
          setNeedsPin(true);
        }
      } finally {
        if (request === generation.current) setBusy(false);
      }
    },
    [group.id, group.teacherId, student.id],
  );
  useEffect(() => {
    const pin = localStorage.getItem("rsa_pinned_student_pin_" + group.id);
    if (pin) refresh(pin);
    else setNeedsPin(true);
    return () => {
      // This counter invalidates requests; it is not a DOM ref.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
    };
  }, [refresh, group.id]);
  const today = localDay();
  const configured = (rows || []).filter((r) => r.configured);
  const due = configured
    .filter((r) => r.dueDate <= today)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const current = due[0] || configured[0];
  const unpaid = due.filter((r) => !r.paid);
  return (
    <section className="student-payment" aria-label="Mening to‘lovim">
      <h2>To‘lov</h2>
      {busy && <p role="status">Yuklanmoqda…</p>}
      {error && <p role="alert">{error}</p>}
      {needsPin && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const pin = new FormData(e.currentTarget).get("pin");
            if (!busy) refresh(pin);
          }}
        >
          <label>
            To‘lovni ko‘rish uchun PIN
            <input
              aria-label="To‘lov PIN-kodi"
              name="pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4}"
              maxLength={4}
              required
              autoComplete="off"
            />
          </label>
          <button disabled={busy} type="submit">
            Ko‘rish
          </button>
        </form>
      )}
      {rows && !current && <p>To‘lov sanasi hali belgilanmagan.</p>}
      {current && (
        <>
          <dl>
            <dt>To‘lov sanasi</dt>
            <dd>{dateText(current.dueDate)}</dd>
            <dt>Holat</dt>
            <dd>{current.paid ? "Berdi" : "Bermadi"}</dd>
            <dt>Keyingi to‘lov</dt>
            <dd>{dateText(current.nextDueDate)}</dd>
          </dl>
          {unpaid.some((r) => r.id !== current.id) && (
            <ul aria-label="Oldingi to‘lanmagan davrlar">
              {unpaid
                .filter((r) => r.id !== current.id)
                .map((r) => (
                  <li key={r.id}>{dateText(r.dueDate)} · Bermadi</li>
                ))}
            </ul>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => refresh(verifiedPin.current)}
          >
            Yangilash
          </button>
        </>
      )}
    </section>
  );
}
