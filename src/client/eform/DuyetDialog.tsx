"use client";

import { useEffect, useRef } from "react";
import { BTN_CHINH, BTN_OUTLINE } from "@/client/eform/fields";
import type { ApprovalScope } from "@/shared/clinical/approvals";

export type TrangThaiDuyet = "unapproved" | "current" | "changed";

const NHAN_DUYET: Record<TrangThaiDuyet, string> = { unapproved: "Chưa duyệt", current: "Đã duyệt", changed: "Đã sửa sau khi duyệt" };

interface Props {
  muc: { scope: ApprovalScope; nhan: string; state: TrangThaiDuyet }[];
  chon: ApprovalScope[];
  onChon: (next: ApprovalScope[]) => void;
  daKiemTra: boolean;
  onDaKiemTra: (value: boolean) => void;
  onDuyet: () => void;
  /** Đang lưu, đang tải hoặc còn thay đổi chưa Lưu */
  khoaThaoTac: boolean;
  /** Lượt khám đã hoàn tất */
  khoa: boolean;
  chuaLuu: boolean;
  duyetDu: boolean;
  donChuaDeCap: boolean;
  /** Nút in ngay trong hộp khi đã đủ điều kiện */
  inPhieu?: () => void;
  inDon?: () => void;
  onClose: () => void;
}

/**
 * Duyệt từng phần, dời từ đầu phiếu vào menu In ▾ (Phiên 3, 30/11), rồi vào menu ⋯ cạnh tab (G1.8, 30/11):
 * In không còn đợi Duyệt, bấm In tự ghi nhận duyệt ngầm. Hộp này giữ cho ai muốn duyệt riêng từng phần.
 * Đổi trạng thái lượt khám (Chờ kết quả, Tiếp tục, Hoàn tất) nằm ở ô Trạng thái của thanh đáy.
 */
export function DuyetDialog({ muc, chon, onChon, daKiemTra, onDaKiemTra, onDuyet, khoaThaoTac, khoa, chuaLuu, duyetDu, donChuaDeCap, inPhieu, inDon, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const inRoi = (fn: () => void) => () => {
    ref.current?.close();
    fn();
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label="Duyệt từng phần hồ sơ"
      className="m-auto w-full max-w-lg rounded-xl p-5 text-sm text-ef-chu shadow-xl backdrop:bg-ef-dam/40"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ef-dam">Duyệt từng phần</h2>
        <button type="button" className={BTN_OUTLINE} onClick={() => ref.current?.close()}>
          Đóng
        </button>
      </div>
      <p className="mb-3 text-xs text-ef-phu">Duyệt không kết thúc lượt khám. Sửa phần nào thì chỉ phần đó cần duyệt lại; các bản đã duyệt trước đó vẫn được lưu.</p>
      <ul className="space-y-1">
        {muc.map(({ scope, nhan, state }) => (
          <li key={scope} className="flex items-center gap-2 text-[13px]">
            <input
              id={`duyet-${scope}`}
              type="checkbox"
              disabled={khoaThaoTac || state === "current" || khoa}
              checked={chon.includes(scope)}
              onChange={(event) => onChon(event.target.checked ? [...chon, scope] : chon.filter((item) => item !== scope))}
            />
            <label htmlFor={`duyet-${scope}`}>{nhan}</label>
            <span className={`rounded-full px-2 text-[11px] ${state === "current" ? "bg-ef-xanh/10 text-ef-xanh" : "bg-ef-nen text-ef-phu"}`}>{NHAN_DUYET[state]}</span>
          </li>
        ))}
      </ul>
      {donChuaDeCap && <p className="mt-1 text-xs text-ef-phu">Chưa xác nhận có hay không kê đơn thuốc.</p>}
      <label className="mt-3 flex items-start gap-2 text-xs">
        <input type="checkbox" checked={daKiemTra} onChange={(event) => onDaKiemTra(event.target.checked)} disabled={khoaThaoTac || khoa} />
        Tôi đã kiểm tra nội dung các phần đã chọn và các điểm AI đánh dấu.
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={BTN_OUTLINE} onClick={onDuyet} disabled={khoaThaoTac || khoa || !daKiemTra || chon.length === 0}>
          Duyệt các phần đã chọn
        </button>
        <span className="text-xs text-ef-phu">{duyetDu && !chuaLuu ? "Đã duyệt đủ các phần" : chuaLuu ? "Còn thay đổi chưa lưu, lưu rồi mới duyệt" : "Bấm In cũng tự ghi nhận duyệt các phần đủ điều kiện"}</span>
      </div>
      {(inPhieu || inDon) && (
        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-ef-vien/70 pt-3">
          {inPhieu && <button type="button" className={BTN_CHINH} onClick={inRoi(inPhieu)}>In phiếu khám</button>}
          {inDon && <button type="button" className={BTN_CHINH} onClick={inRoi(inDon)}>In đơn thuốc</button>}
        </div>
      )}
    </dialog>
  );
}
