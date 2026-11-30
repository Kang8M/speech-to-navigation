"use client";

import { useEffect, useRef } from "react";
import { TriangleAlert } from "lucide-react";
import { BTN_CHINH, BTN_OUTLINE } from "@/client/eform/fields";

interface Props {
  /** Nhãn các ô AI điền chưa xem (đọc từ phiếu đang hiện), có thể ít hơn soO khi đang ở tab khác */
  nhan: string[];
  soO: number;
  /** Số dòng thuốc chưa chọn đúng trong danh mục (chỉ tính khi in đơn) */
  soThuoc: number;
  /** "Vẫn in" hoặc "Vẫn hoàn tất" */
  nutVan: string;
  dangXuLy: boolean;
  onXem: () => void;
  onVan: () => void;
  onClose: () => void;
}

const HIEN_TOI_DA = 6;

/**
 * Hộp nhắc trước khi In hoặc Hoàn tất (G1.8, 30/11): thay bước Duyệt khoá nút In.
 * Bấm "Vẫn in" thì EformScreen ghi nhận duyệt ngầm các phần đủ điều kiện rồi in.
 */
export function NhacInDialog({ nhan, soO, soThuoc, nutVan, dangXuLy, onXem, onVan, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const dongRoi = (fn: () => void) => () => {
    ref.current?.close();
    fn();
  };
  const tieuDe = [soO > 0 ? `${soO} ô AI điền chưa xem` : "", soThuoc > 0 ? `${soThuoc} thuốc chưa chọn đúng trong danh mục` : ""].filter(Boolean).join(" và ");

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label="Nhắc trước khi in"
      className="m-auto w-full max-w-md rounded-xl p-5 text-sm text-ef-chu shadow-xl backdrop:bg-ef-dam/40"
    >
      <h2 className="mb-2 flex items-start gap-2 text-base font-bold text-ef-dam">
        <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-xem" />
        Còn {tieuDe}
      </h2>
      {nhan.length > 0 && (
        <p className="mb-3 text-[13px] text-ef-phu">
          {nhan.slice(0, HIEN_TOI_DA).join(" · ")}
          {nhan.length > HIEN_TOI_DA && ` · và ${nhan.length - HIEN_TOI_DA} ô khác`}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={BTN_OUTLINE} onClick={dongRoi(onXem)} disabled={dangXuLy}>
          Xem từng ô
        </button>
        <button type="button" className={BTN_CHINH} onClick={dongRoi(onVan)} disabled={dangXuLy}>
          {nutVan}
        </button>
      </div>
    </dialog>
  );
}
