import ProjectSelect from "../common/ProjectSelect";
import PaymentSmsPanel from "./PaymentSmsPanel";
import React, { useEffect, useRef, useState } from "react";
import { financeApi, localDay } from "../../utils/finance";
import "./FinanceWorkspace.css";

const dateText = (value) => value ? value.split("-").reverse().join(".") : "—";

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
  const groups = [
    ...new Map(
      rows
        .filter((r) => !teacher || r.teacherId === teacher)
        .map((r) => [JSON.stringify([r.teacherId, r.groupId]), r.groupName]),
    ).entries(),
  ];
  const visible = rows.filter(
    (r) =>
      (!teacher || r.teacherId === teacher) &&
      (!group || JSON.stringify([r.teacherId, r.groupId]) === group) &&
      (!query ||
        (r.studentName + " " + r.groupName)
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())) &&
      (filter === "all" ||
        (filter === "setup"
          ? !r.configured
          : r.configured && !r.paid && r.dueDate <= localDay())),
  );
  const open = (value) => {
    attempt.current = null;
    setFailure("");
    setDialog(value);
  };
  async function submit(event) {
    event.preventDefault();
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setFailure("");
    setNotice("");
    const values = new FormData(event.currentTarget);
    const type = dialog.kind === "setup" ? "billing_setup" : "billing_mark";
    const payload =
      dialog.kind === "setup"
        ? {
            studentKey: dialog.row.key,
            mode: values.get("mode"),
            start: values.get("start"),
          }
        : { cycleId: dialog.row.id, paid: dialog.kind === "paid" };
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
  const hasFilters = !!(query.trim() || teacher || group);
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
        <button
          type="button"
          aria-pressed={filter === "due"}
          onClick={() => setFilter("due")}
        >
          To‘lov vaqti kelganlar
        </button>
        <button
          type="button"
          aria-pressed={filter === "all"}
          onClick={() => setFilter("all")}
        >
          Barchasi
        </button>
        <button
          type="button"
          aria-pressed={filter === "setup"}
          onClick={() => setFilter("setup")}
        >
          Sana belgilanmagan
        </button>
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
          <ProjectSelect label="Guruh" className="sf-select" value={group} onChange={setGroup} options={[{value: "", label: "Barcha guruhlar"}, ...groups.map(([value, label]) => ({value, label}))]} />
        </label>
        {hasFilters && <button type="button" className="sf-clear" onClick={() => { setQuery(""); setTeacher(""); setGroup(""); }}>Filtrlarni tozalash</button>}
      </div>
      {loading && !snapshot ? (
        <p role="status">Yuklanmoqda…</p>
      ) : !snapshot ? null : (
        <div className="sf-table-wrap">
          <table>
            <thead>
              <tr>
                <th>O‘quvchi</th>
                <th>Guruh</th>
                <th>To‘lov sanasi</th>
                <th>Holat</th>
                <th>
                  <span className="sf-sr">Amal</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>{row.studentName}</td>
                  <td>
                    {row.groupName}
                    {!row.days.length && (
                      <small>Guruh dars kunlarini belgilang.</small>
                    )}
                    {admin && <small>{row.teacherName}</small>}
                  </td>
                  <td data-label="To‘lov">
                    {dateText(row.dueDate)}
                    {row.configured && (
                      <small>Keyingi: {dateText(row.nextDueDate)}</small>
                    )}
                  </td>
                  <td>
                    {row.configured ? (
                      <span className={row.paid ? "sf-paid" : ""}>
                        {row.paid ? "Berdi" : "Bermadi"}
                      </span>
                    ) : (
                      "Sana belgilanmagan"
                    )}
                  </td>
                  <td>
                    {!row.configured ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => open({ kind: "setup", row })}
                      >
                        Sanani belgilash
                      </button>
                    ) : row.paid ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => open({ kind: "undo", row })}
                      >
                        Belgini qaytarish
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="sf-primary"
                        disabled={busy}
                        onClick={async () => {
                          if (working.current) return;
                          working.current = true;
                          setBusy(true);
                          setFailure("");
                          setNotice("");
                          const payload = { cycleId: row.id, paid: true };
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
                              body: JSON.stringify({
                                ...attempt.current,
                                type: "billing_mark",
                                payload,
                              }),
                            });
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
                        }}
                      >
                        Berdi
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan="5">
                    {hasFilters ? "Tanlangan filtrlar bo‘yicha o‘quvchi topilmadi." : filter === "due"
                      ? "To‘lov vaqti kelgan, bermagan o‘quvchilar yo‘q."
                      : filter === "setup"
                        ? "Barcha to‘lov sanalari belgilangan."
                        : "O‘quvchilar topilmadi."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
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
