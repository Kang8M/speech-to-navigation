"use client";

import { Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tim";

/**
 * Vỏ bong bóng Trợ lý: nút tròn góc dưới phải, bấm hoặc F2 để mở, Esc để đóng và trả con trỏ về ô đang gõ.
 * Khung luôn được render (đóng thì `hidden`) để phần bên trong giữ state và vẫn nhận chữ từ micro.
 * `tuMo`: phiếu còn trống lúc vào trang thì tự mở và đặt con trỏ vào ô gõ (chỉ xét một lần, lúc mở trang).
 */
export function BongBong({
  children,
  dangGhi,
  tuMo = false,
  nhan = "Trợ lý điền phiếu",
}: {
  children: ReactNode;
  dangGhi: boolean;
  tuMo?: boolean;
  /** Nhãn đọc cho dialog và nút tròn; trang ngoài dùng "Trợ lý" */
  nhan?: string;
}) {
  const [mo, setMo] = useState(false);
  /** Phần tử cuối cùng được focus ngoài bong bóng; đóng lại thì trả con trỏ về đó */
  const truocDo = useRef<HTMLElement | null>(null);
  const nut = useRef<HTMLButtonElement>(null);
  const khung = useRef<HTMLDivElement>(null);
  const moRef = useRef(false);
  const khongGiuCon = useRef(false);

  const doiTrangThai = (moi: boolean, giuCon = false) => {
    if (moi === moRef.current) return;
    moRef.current = moi;
    khongGiuCon.current = giuCon;
    setMo(moi);
    if (!moi) {
      const dich = truocDo.current;
      const dungDuoc = dich && dich.isConnected && !(dich as HTMLInputElement).disabled && !dich.matches(":disabled");
      (dungDuoc ? dich : nut.current)?.focus();
    }
  };

  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target;
      if (!(t instanceof HTMLElement) || t === document.body) return;
      if (nut.current?.contains(t) || khung.current?.contains(t)) return;
      truocDo.current = t;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, []);

  // Ghi âm tự dừng (lỗi, quá 600 giây) lúc đang đóng: mở khung để bác sĩ thấy lý do, không cướp con trỏ
  const dangGhiTruoc = useRef(dangGhi);
  useEffect(() => {
    if (dangGhiTruoc.current && !dangGhi && !moRef.current) doiTrangThai(true, true);
    dangGhiTruoc.current = dangGhi;
  }, [dangGhi]);

  const tuMoLucDau = useRef(tuMo);
  useEffect(() => {
    // Chỉ xét lúc mở trang
    if (tuMoLucDau.current) doiTrangThai(true);
  }, []);

  // F2: phím chức năng còn trống trên trình duyệt, không đụng việc gõ chữ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F2" || e.repeat) return;
      e.preventDefault();
      doiTrangThai(!moRef.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!mo || khongGiuCon.current) return;
    const o = khung.current?.querySelector<HTMLElement>("input:not(:disabled), textarea:not(:disabled)");
    (o ?? khung.current)?.focus({ preventScroll: true });
  }, [mo]);

  return (
    // Lớp bọc không nhận chuột: vùng trống giữa khung và nút tròn từng che menu In ▾ của thanh đáy (bấm "Phiếu khám" không ăn khi bong bóng mở)
    <div className="pointer-events-none fixed right-4 bottom-[calc(var(--cao-day,0px)+1rem)] z-40 flex flex-col items-end gap-2 sm:right-6 print:hidden">
      <div
        ref={khung}
        id="khung-tro-ly"
        role="dialog"
        aria-label={nhan}
        tabIndex={-1}
        hidden={!mo}
        className="pointer-events-auto max-h-[calc(var(--vh-bu)*100-var(--cao-dau,0px)-var(--cao-day,0px)-6rem)] w-[26rem] max-w-[calc(var(--vw-bu)*100-2rem)] overflow-y-auto rounded-xl border border-tim-vien bg-white text-[13px] shadow-[0_12px_32px_-12px_rgba(26,37,51,0.35)] outline-none"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing) {
            e.stopPropagation();
            doiTrangThai(false);
          }
        }}
      >
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-tim-vien/60 bg-tim-nhat px-3.5 py-2">
          <span className="font-semibold text-tim">Trợ lý</span>
          <button
            type="button"
            aria-label="Đóng trợ lý"
            title="Đóng trợ lý"
            className={`ml-auto rounded px-1.5 text-base leading-none text-ef-phu hover:text-ef-chu ${FOCUS}`}
            onClick={() => doiTrangThai(false)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="flex flex-col gap-3 p-3">{children}</div>
      </div>
      <button
        ref={nut}
        type="button"
        aria-label={dangGhi ? `${nhan}, đang ghi âm` : nhan}
        aria-expanded={mo}
        aria-controls="khung-tro-ly"
        title="Trợ lý (F2)"
        className={`pointer-events-auto relative flex h-12 w-12 items-center justify-center rounded-full bg-tim text-lg text-white shadow-lg hover:opacity-90 ${FOCUS}`}
        onClick={() => doiTrangThai(!moRef.current)}
      >
        <Sparkles className="size-5" aria-hidden />
        {dangGhi && (
          <span className="absolute right-0.5 top-0.5 h-3 w-3 rounded-full border-2 border-white bg-ef-do" role="img" aria-label="Đang ghi âm" />
        )}
      </button>
    </div>
  );
}
