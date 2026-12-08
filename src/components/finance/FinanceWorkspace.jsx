import ProjectSelect from "../common/ProjectSelect";
import PaymentSmsPanel from "./PaymentSmsPanel";
import React, { useEffect, useRef, useState } from "react";
import { financeApi, localDay } from "../../utils/finance";
import {
  billingGroupKey,
  billingStatus,
  buildBillingReport,
  compareBillingGroups,
  dateText,
  markedDateText,
} from "../../utils/billingReport";
import "./FinanceWorkspace.css";

const tabs = {
  due: "To‘lov vaqti kelganlar",
  all: "Barchasi",
  setup: "Sana belgilanmagan",
};

export default function FinanceWorkspace({ finance }) {
  const { snapshot, error, loading, refresh } = finance;
  const [smsOpen, setSmsOpen] = useState(false);
  const [filter, setFilter] = useState("due");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [teacher, setTeacher] = useState("");
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const attempt = useRef(null);
  const working = useRef(false);
  const modal = useRef(null);
  useEffect(() => {
    if (!dialog || !modal.current || modal.current.open) return;
    const previous = document.activeElement;
    modal.current.showModal();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [dialog]);
  const rows = snapshot?.state.rows || [];
  const admin = snapshot?.actor.role === "admin";
  const teachers = [
    ...new Map(rows.map((r) => [r.teacherId, r.teacherName])).entries(),
  ];
  const teacherRows = teacher ? rows.filter((row) => row.teacherId === teacher) : rows;
  const groups = [...new Map(teacherRows.map((row) => {
    const key = billingGroupKey(row);
    return [key, { key, groupName: row.groupName, teacherName: row.teacherName }];
  })).values()].sort(compareBillingGroups);
  const search = query.trim().toLocaleLowerCase();
  const today = localDay();
  const visible = teacherRows.filter(
    (r) =>
      (!group || billingGroupKey(r) === group) &&
      (!search ||
        (r.studentName + " " + r.groupName)
          .toLocaleLowerCase()
          .includes(search)) &&
      (filter === "all" ||
        (filter === "setup"
          ? !r.configured
          : r.configured && !r.paid && r.dueDate <= today)),
  );
  const report = buildBillingReport(visible);
  const hasFilters = !!(search || teacher || group);
  async function exportReport() {
    setExporting(true);
    setExportError("");
    try {
      const { downloadBillingReport } = await import("../../utils/billingReportPdf");
      await downloadBillingReport(report, { admin, statusLabel: tabs[filter], reportDay: today });
    } catch {
      setExportError("PDF yuklanmadi. Qayta urinib ko‘ring.");
    } finally {
      setExporting(false);
    }
  }
  const open = (value) => {
    attempt.current = null;
    setFailure("");
    setDialog(value);
  };
  async function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const type = dialog.kind === "setup" ? "billing_setup" : "billing_mark";
    const payload =
      dialog.kind === "setup"
        ? {
            studentKey: dialog.row.key,
            mode: values.get("mode"),
            start: values.get("start"),
          }
        : { cycleId: dialog.row.id, paid: false };
    await savePayment(type, payload);
  }
  async function savePayment(type, payload) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setFailure("");
    setNotice("");
    const fingerprint = JSON.stringify(payload);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = {
        fingerprint,
        key: crypto.randomUUID(),
        revision: snapshot.revision,
      };
    try {
      await financeApi("/commands", {
        method: "POST",
        body: JSON.stringify({ ...attempt.current, type, payload }),
      });
      setDialog(null);
      attempt.current = null;
      setNotice("Saqlandi.");
      await refresh();
    } catch (e) {
      setFailure(e.message);
      if (e.status === 409) {
        attempt.current = null;
        await refresh().catch(() => {});
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  if (smsOpen && admin)
    return <PaymentSmsPanel onBack={() => setSmsOpen(false)} />;
  return (
    <section className="simple-finance" aria-label="Moliya" aria-busy={loading}>
      <header className="sf-header">
        <div>
          <h1>Moliya</h1>
          <p>To‘lov sanasi va holati</p>
        </div>
        <div className="sf-header-actions">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => refresh().catch(() => {})}
          >
            Yangilash
          </button>
          {admin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setSmsOpen(true)}
            >
              SMS yuborish
            </button>
          )}
        </div>
      </header>
      {(error || (!dialog && failure)) && (
        <p role="alert">{error || failure}</p>
      )}
      {notice && <p role="status">{notice}</p>}
      <nav className="sf-tabs" aria-label="To‘lovlar">
        {Object.entries(tabs).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="sf-filters">
        <label>
          Qidiruv
          <input
            type="search"
            placeholder="O‘quvchi yoki guruh"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {admin && (
          <label>
            O‘qituvchi
            <ProjectSelect label="O‘qituvchi" className="sf-select" value={teacher} onChange={(value) => { setTeacher(value); setGroup(""); }} options={[{value: "", label: "Barcha o‘qituvchilar"}, ...teachers.map(([value, label]) => ({value, label}))]} />
          </label>
        )}
        <label>
          Guruh
          <ProjectSelect
            label="Guruh"
            className="sf-select"
            value={group}
            onChange={setGroup}
            options={[
              { value: "", label: "Barcha guruhlar" },
              ...groups.map(({ key, groupName, teacherName }) => ({
                value: key,
                label: admin && !teacher ? `${groupName} (${teacherName})` : groupName,
              })),
            ]}
          />
        </label>
        {hasFilters && <button type="button" className="sf-clear" onClick={() => { setQuery(""); setTeacher(""); setGroup(""); }}>Filtrlarni tozalash</button>}
      </div>
      {loading && !snapshot ? (
        <p role="status">Yuklanmoqda…</p>
      ) : !snapshot ? null : (
        <>
          <div className="sf-report-actions">
            <p aria-live="polite">Jami <strong>{report.studentCount}</strong> nafar o‘quvchi</p>
            <button
              type="button"
              disabled={!report.studentCount || loading || busy || exporting || !!error}
              onClick={exportReport}
            >
              {exporting ? "PDF tayyorlanmoqda…" : "PDF yuklab olish"}
            </button>
          </div>
          {exportError && <p role="alert">{exportError}</p>}
          {!report.groups.length && (
            <p className="sf-empty">
              {hasFilters ? "Tanlangan filtrlar bo‘yicha o‘quvchi topilmadi." : filter === "due"
                ? "To‘lov vaqti kelgan, bermagan o‘quvchilar yo‘q."
                : filter === "setup"
                  ? "Barcha to‘lov sanalari belgilangan."
                  : "O‘quvchilar topilmadi."}
            </p>
          )}
          {report.groups.map((group) => (
            <section className="sf-group" key={group.key}>
              <header className="sf-group-header">
                <h2>{group.groupName}</h2>
                <p>{group.studentCount} nafar o‘quvchi</p>
                {admin && <p>{group.teacherName}</p>}
              </header>
              {!group.hasSchedule && <p className="sf-group-note">Guruh dars kunlarini belgilang.</p>}
              <div className="sf-table-wrap">
                <table aria-label={admin ? `${group.groupName} (${group.teacherName})` : group.groupName}>
                  <thead>
                    <tr>
                      <th scope="col">O‘quvchi</th>
                      <th scope="col">To‘lov sanalari</th>
                      <th scope="col">Holat</th>
                      <th scope="col"><span className="sf-sr">Amal</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.rows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.studentName}</td>
                        <td data-label="Muddat">
                          {dateText(row.dueDate)}
                          {row.configured && <small>Keyingi muddat {dateText(row.nextDueDate)}</small>}
                          {row.paid && row.paidAt && <small>Belgilangan sana {markedDateText(row)}</small>}
                        </td>
                        <td className={row.paid ? "sf-paid" : undefined}>{billingStatus(row)}</td>
                        <td>
                          {!row.configured ? (
                            <button type="button" disabled={busy} onClick={() => open({ kind: "setup", row })}>
                              Sanani belgilash
                            </button>
                          ) : row.paid ? (
                            <button type="button" disabled={busy} onClick={() => open({ kind: "undo", row })}>
                              Belgini qaytarish
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="sf-primary"
                              disabled={busy}
                              onClick={() => savePayment("billing_mark", { cycleId: row.id, paid: true })}
                            >
                              Berdi
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
      {dialog && (
        <dialog
          ref={modal}
          className="sf-dialog"
          aria-labelledby="sf-title"
          onCancel={(e) => {
            if (busy) e.preventDefault();
            else setDialog(null);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) {
              const r = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < r.left ||
                e.clientX > r.right ||
                e.clientY < r.top ||
                e.clientY > r.bottom
              )
                setDialog(null);
            }
          }}
        >
          <form onSubmit={submit} aria-busy={busy}>
            <fieldset disabled={busy}>
            <h2 id="sf-title">
              {dialog.kind === "setup" ? "To‘lov sanasi" : "Belgini qaytarish"}
            </h2>
            <p>
              {dialog.row.studentName} · {dialog.row.groupName}
            </p>
            {dialog.kind === "setup" ? (
              <>
                <label>
                  Hisob boshlanishi
                  <select name="mode" defaultValue="next" autoFocus>
                    <option value="next">Keyingi to‘lov sanasidan</option>
                    <option value="trial">Birinchi sinov darsidan</option>
                  </select>
                </label>
                <label>
                  Sana
                  <input
                    name="start"
                    type="date"
                    required
                    defaultValue={localDay()}
                  />
                </label>
                <p>To‘lov har 12 ta jadvaldagi dars uchun belgilanadi.</p>
              </>
            ) : (
              <p>
                {dateText(dialog.row.dueDate)} sanasidagi to‘lov “Bermadi” deb
                qaytarilsinmi?
              </p>
            )}
            {failure && <p role="alert">{failure}</p>}
            <div className="sf-dialog-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Bekor qilish
              </button>
              <button type="submit" className="sf-primary" disabled={busy}>
                {busy
                  ? "Saqlanmoqda…"
                  : dialog.kind === "setup"
                    ? "Saqlash"
                    : "Qaytarish"}
              </button>
            </div>
            </fieldset>
          </form>
        </dialog>
      )}
    </section>
  );
}
