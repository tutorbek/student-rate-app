import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import "./ProjectSelect.css";

export default function ProjectSelect({
  value,
  onChange,
  options,
  label,
  id,
  disabled = false,
  className = "form-input",
}) {
  const generatedId = useId();
  const listId = `${generatedId}-options`;
  const trigger = useRef(null);
  const menu = useRef(null);
  const search = useRef({ text: "", time: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState(null);
  const selected = options.findIndex(
    (option) => String(option.value) === String(value),
  );

  const placeMenu = useCallback(() => {
    if (!trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop || 0;
    const bottom = top + (viewport?.height || window.innerHeight);
    const right =
      (viewport?.offsetLeft || 0) + (viewport?.width || window.innerWidth);
    const below = bottom - rect.bottom - 12;
    const above = rect.top - top - 12;
    const flip =
      below < Math.min(options.length * 44 + 8, 220) && above > below;
    const height = Math.max(44, Math.min(272, flip ? above : below));
    // The app zooms body on desktop. Convert viewport geometry to the portal's CSS coordinates.
    const zoom = Number.parseFloat(getComputedStyle(document.body).zoom) || 1;
    const width = Math.min(rect.width, right - 16);
    setPosition({
      left: Math.max(8, Math.min(rect.left, right - width - 8)) / zoom,
      top: (flip ? rect.top - 4 : rect.bottom + 4) / zoom,
      width: width / zoom,
      maxHeight: height / zoom,
      transform: flip ? "translateY(-100%)" : undefined,
    });
  }, [options.length]);

  useLayoutEffect(() => {
    if (open) placeMenu();
  }, [open, placeMenu]);

  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (
        !trigger.current?.contains(event.target) &&
        !menu.current?.contains(event.target)
      )
        setOpen(false);
    };
    const scroll = (event) => {
      if (menu.current?.contains(event.target)) return;
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      // Browser focus may scroll the form after opening. Keep the menu anchored,
      // closing only when the trigger leaves its visible scroll area.
      for (
        let parent = trigger.current.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        if (!/(auto|scroll|hidden)/.test(getComputedStyle(parent).overflowY))
          continue;
        const bounds = parent.getBoundingClientRect();
        if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) {
          setOpen(false);
          return;
        }
      }
      placeMenu();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", placeMenu);
    window.visualViewport?.addEventListener("resize", placeMenu);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", placeMenu);
      window.visualViewport?.removeEventListener("resize", placeMenu);
    };
  }, [open, placeMenu]);

  useLayoutEffect(() => {
    if (!open || !position || !menu.current) return;
    const container = menu.current;
    const option = container.querySelector(`[data-index="${active}"]`);
    if (!option) return;
    if (option.offsetTop < container.scrollTop)
      container.scrollTop = option.offsetTop;
    else if (
      option.offsetTop + option.offsetHeight >
      container.scrollTop + container.clientHeight
    )
      container.scrollTop =
        option.offsetTop + option.offsetHeight - container.clientHeight;
  }, [open, active, position]);

  const show = (index = Math.max(0, selected)) => {
    if (disabled || !options.length) return;
    setActive(index);
    setPosition(null);
    setOpen(true);
    search.current = { text: "", time: 0 };
  };
  const choose = (index) => {
    if (!options[index]) return;
    onChange(options[index].value);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const keyDown = (event) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (!open)
        show(
          event.key === "End"
            ? options.length - 1
            : event.key === "Home"
              ? 0
              : Math.max(0, selected),
        );
      else
        setActive((index) =>
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? options.length - 1
              : Math.max(
                  0,
                  Math.min(
                    options.length - 1,
                    index + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
        );
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(active);
      else show();
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      const now = Date.now();
      const text =
        (now - search.current.time < 700 ? search.current.text : "") +
        event.key.toLocaleLowerCase();
      search.current = { text, time: now };
      const index = options.findIndex((option) =>
        option.label.toLocaleLowerCase().startsWith(text),
      );
      if (index >= 0) {
        if (!open) {
          show(index);
          search.current = { text, time: now };
        } else setActive(index);
      }
    }
  };
  return (
    <>
      <button
        ref={trigger}
        id={id || generatedId}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        disabled={disabled}
        className={`project-select-trigger ${className}`}
        onKeyDown={keyDown}
        onClick={() => (open ? setOpen(false) : show())}
        onBlur={() => setOpen(false)}
      >
        <span>{options[selected]?.label || "Tanlang"}</span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open &&
        position &&
        createPortal(
          <div
            ref={menu}
            id={listId}
            role="listbox"
            aria-label={label}
            className="project-select-menu"
            style={position}
            onMouseDown={(event) => event.preventDefault()}
          >
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === selected}
                data-index={index}
                data-active={index === active}
                className="project-select-option"
                onPointerMove={(event) => {
                  if (event.pointerType === "mouse") setActive(index);
                }}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                {index === selected && (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="m5 12 4 4L19 6" />
                  </svg>
                )}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
