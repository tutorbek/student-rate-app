import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useModalDismiss } from "../../hooks/useModalDismiss";

export default function FinanceDialog({
  title,
  fields,
  onSubmit,
  onClose,
  busy,
  blocked = false,
  error,
}) {
  const panel = useRef(null),
    first = useRef(null);
  useModalDismiss(true, () => {
    if (!busy) onClose();
  });
  useEffect(() => {
    const previous = document.activeElement;
    first.current?.focus();
    return () => previous?.focus();
  }, []);
  const trap = (e) => {
    if (e.key !== "Tab") return;
    const nodes = [
      ...panel.current.querySelectorAll("input,select,textarea,button"),
    ].filter((n) => !n.disabled);
    if (!nodes.length) return;
    if (e.shiftKey && document.activeElement === nodes[0]) {
      e.preventDefault();
      nodes.at(-1).focus();
    } else if (!e.shiftKey && document.activeElement === nodes.at(-1)) {
      e.preventDefault();
      nodes[0].focus();
    }
  };
  return createPortal(
    <div
      className="finance-dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="finance-dialog finance-workspace"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="finance-dialog-title"
        onKeyDown={trap}
      >
        <h3 id="finance-dialog-title">{title}</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          {fields.map((f, index) => (
            <label
              className="finance-field"
              key={f.name}
              htmlFor={"fin-" + f.name}
            >
              <span>{f.label}</span>
              {f.options ? (
                <select
                  id={"fin-" + f.name}
                  name={f.name}
                  defaultValue={f.value ?? ""}
                  required={f.required !== false}
                  disabled={busy}
                  ref={index === 0 ? first : null}
                >
                  {f.required === false && (
                    <option value="">Tanlanmagan</option>
                  )}
                  {f.options.map((o) => (
                    <option value={o.value} key={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  id={"fin-" + f.name}
                  name={f.name}
                  defaultValue={f.value || ""}
                  required={f.required !== false}
                  maxLength={1000}
                  disabled={busy}
                  ref={index === 0 ? first : null}
                />
              ) : (
                <input
                  id={"fin-" + f.name}
                  name={f.name}
                  type={f.type || "text"}
                  defaultValue={f.value ?? ""}
                  required={f.required !== false}
                  min={f.min ?? (f.type === "number" ? 0 : undefined)}
                  step={f.type === "number" ? 1 : undefined}
                  max={f.type === "number" ? 1e12 : undefined}
                  disabled={busy}
                  ref={index === 0 ? first : null}
                />
              )}
              {f.help && <small>{f.help}</small>}
            </label>
          ))}
          {error && (
            <p role="alert" className="finance-error">
              {error}
            </p>
          )}
          <div className="finance-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={busy}
            >
              Bekor qilish
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={busy || blocked}
            >
              {busy ? "Saqlanmoqda…" : "Tasdiqlash"}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}
