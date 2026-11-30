"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface Props {
  /** Nội dung nút mở menu. */
  label: ReactNode;
  ariaLabel?: string;
  /** Gợi ý khi rê chuột vào nút. */
  title?: string;
  buttonClassName: string;
  /** Căn mép phải của menu với nút (cho nút ở góc phải). */
  alignRight?: boolean;
  /** Các mục `role="menuitem"`; bấm một mục (đang bật) thì menu tự đóng và trả focus về nút. */
  children: ReactNode;
}

/**
 * Menu thả xuống dùng được bằng bàn phím: Enter/Space/mũi tên xuống mở và focus mục đầu tiên còn bấm được,
 * mũi tên lên/xuống/Home/End di chuyển, Esc đóng và trả focus về nút, bấm ra ngoài hoặc Tab ra ngoài thì đóng.
 */
export function PopupMenu({ label, ariaLabel, title, buttonClassName, alignRight = false, children }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const items = () =>
    Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);

  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (!open) return;
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      e.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    if (e.key === "ArrowDown") move(index + 1);
    else if (e.key === "ArrowUp") move(index - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(list.length - 1);
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        // Focus ra khỏi cả khối (Tab) thì đóng, không giành lại focus.
        if (open && !rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel}
        title={title}
        className={buttonClassName}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {label}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('[role="menuitem"]')) close();
          }}
          className={`absolute z-20 mt-1 min-w-64 max-w-[22rem] border border-gray-300 bg-white py-1 shadow-md ${alignRight ? "right-0" : "left-0"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
