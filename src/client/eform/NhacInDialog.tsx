"use client";

import { useEffect, useRef } from "react";
import { TriangleAlert } from "lucide-react";
import { BTN_CHINH, BTN_OUTLINE } from "@/client/eform/fields";

interface Props {
  /** Nhãn các ô cần xem lại (đọc từ phiếu đang hiện), có thể ít hơn soO khi đang ở tab khác */
  nhan: string[];
  soO: number;
  /** Trong soO: ô AI đoán (bác sĩ chưa nhắc tới), ghi riêng */
  soDoan?: number;
  /** Lỗi của đơn thuốc (chỉ truyền khi in đơn): thuốc chưa đúng danh mục, thiếu liều, thiếu ICD... */
  loiDon: string[];
  /** Việc đang nhắc, dùng cho nhãn truy cập */
  hoanTat?: boolean;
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
export function NhacInDialog({ nhan, soO, soDoan = 0, loiDon, hoanTat, nutVan, dangXuLy, onXem, onVan, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const dongRoi = (fn: () => void) => () => {
    ref.current?.close();
    fn();
  };
  const tieuDe = [soO > 0 ? `${soO} ô cần xem lại` : "", loiDon.length > 0 ? `${loiDon.length} lỗi trong đơn thuốc` : ""].filter(Boolean).join(" và ");

    return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={hoanTat ? "Nhắc trước khi hoàn tất" : "Nhắc trước khi in"}
      className="m-auto w-full max-w-md rounded-xl p-5 text-sm text-ef-chu shadow-xl backdrop:bg-ef-dam/40"
    >
      <h2 className="mb-2 flex items-start gap-2 text-base font-bold text-ef-dam">
        <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-xem" />
        Còn {tieuDe}
      </h2>
      {soDoan > 0 && <p className="mb-2 text-[13px] font-semibold text-ef-do">Trong đó {soDoan} ô AI đoán, chưa nghe thấy (câu bình thường quen dùng, bác sĩ chưa nói tới).</p>}
      {nhan.length > 0 && (
        <p className="mb-3 text-[13px] text-ef-phu">
          {nhan.slice(0, HIEN_TOI_DA).join(" · ")}
          {nhan.length > HIEN_TOI_DA && ` · và ${nhan.length - HIEN_TOI_DA} ô khác`}
        </p>
      )}
      {loiDon.length > 0 && (
        <ul className="mb-3 list-disc space-y-0.5 pl-5 text-[13px] text-ef-phu">
          {loiDon.slice(0, HIEN_TOI_DA).map((loi) => (
            <li key={loi}>{loi}</li>
          ))}
          {loiDon.length > HIEN_TOI_DA && <li>và {loiDon.length - HIEN_TOI_DA} lỗi khác</li>}
        </ul>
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
