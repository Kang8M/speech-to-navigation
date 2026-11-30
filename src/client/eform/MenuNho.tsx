"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Kiểu một dòng trong menu nhỏ */
export const MUC_MENU =
  "flex w-full items-start gap-2 rounded px-2.5 py-1.5 text-left text-[13px] text-ef-chu hover:bg-ef-nen disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ef-xanh";

/**
 * Menu bật ra từ một nút (In ▾, ⋯, ?): bấm ra ngoài hoặc Esc để đóng.
 * `len` mở lên trên (dùng ở thanh đáy). `children` nhận hàm đóng menu để gọi sau khi chọn.
 */
export function MenuNho({
  nhan,
  title,
  ariaLabel,
  className,
  len = false,
  children,
}: {
  nhan: ReactNode;
  title: string;
  ariaLabel?: string;
  className: string;
  len?: boolean;
  children: (dong: () => void) => ReactNode;
}) {
  const [mo, setMo] = useState(false);
  const goc = useRef<HTMLDivElement>(null);
  const nut = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mo) return;
    const onDown = (e: PointerEvent) => {
      if (!goc.current?.contains(e.target as Node)) setMo(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMo(false);
      nut.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [mo]);

  return (
    <div ref={goc} className="relative">
      <button
        ref={nut}
        type="button"
        aria-haspopup="true"
        aria-expanded={mo}
        aria-label={ariaLabel}
        title={title}
        className={className}
        onClick={() => setMo((v) => !v)}
      >
        {nhan}
      </button>
      {mo && (
        <div className={`absolute right-0 z-50 w-64 max-w-[85vw] rounded-lg border border-ef-vien bg-white p-1.5 shadow-lg ${len ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}>
          {children(() => setMo(false))}
        </div>
      )}
    </div>
  );
}
