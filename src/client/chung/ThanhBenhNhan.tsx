"use client";

import { useState, type ReactNode } from "react";
import { Info, Mars, TriangleAlert, Venus } from "lucide-react";

interface Props {
  hoTen: string;
  gioiTinh: string | null;
  /** Ví dụ "48 tuổi"; bỏ trống nếu chưa có nguồn. */
  tuoi?: string;
  pid: string;
  /** Tooltip của PID (vd. mã lượt khám). */
  pidTitle?: string;
  /** Tooltip thông tin phụ cạnh tên (vd. "Sửa lần cuối…"); có thì hiện icon Info nhỏ. */
  ghiChuTen?: string;
  /** Cảnh báo dị ứng; null = chưa ghi nhận. */
  diUng: string | null;
  /** Có thì chip dị ứng bấm được và mở popover chi tiết này. */
  diUngChiTiet?: ReactNode;
  /** Một dòng sinh hiệu, vd. "M 82 · T 37,6°C · HA 122/78 · SpO2 98% · BMI 21,9". */
  sinhHieu: string | null;
  /** Tooltip của dòng sinh hiệu: nhịp thở, chiều cao, cân nặng, đơn vị. */
  sinhHieuTitle?: string;
  /** Phần bên phải (Xem LSKB, Đánh giá ban đầu, nút…). */
  children?: ReactNode;
}

const CHIP_DI_UNG =
  "inline-flex items-center gap-1 rounded-sm bg-ef-do px-2 py-0.5 text-[13px] font-bold text-white";

/**
 * Thanh bệnh nhân dính trên cùng (`sticky top-0`), dùng chung cho phiếu khám và màn lượt khám.
 * Chỉ trình bày: dữ liệu do màn gọi truyền vào.
 */
export function ThanhBenhNhan({ hoTen, gioiTinh, tuoi, pid, pidTitle, ghiChuTen, diUng, diUngChiTiet, sinhHieu, sinhHieuTitle, children }: Props) {
  const [moDiUng, setMoDiUng] = useState(false);
  const IconGioi = gioiTinh === "Nam" ? Mars : gioiTinh === "Nữ" ? Venus : null;

  return (
    <div className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-300 bg-white px-4 py-2 text-[13px] text-ink print:hidden">
      <h1 className="flex items-center gap-1 text-[16px] font-bold text-emr-navy">
        {hoTen}
        {ghiChuTen && (
          <span title={ghiChuTen} className="inline-flex text-muted">
            <Info size={14} aria-hidden="true" />
          </span>
        )}
      </h1>
      {ghiChuTen && <span className="sr-only">{ghiChuTen}</span>}
      <span className="flex items-center gap-1.5">
        {IconGioi ? (
          <span className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[13px] font-semibold text-white ${gioiTinh === "Nam" ? "bg-emr-nam" : "bg-emr-nu"}`}>
            <IconGioi size={14} aria-hidden="true" />
            {gioiTinh}
          </span>
        ) : (
          gioiTinh
        )}
        {tuoi}
      </span>
      <span title={pidTitle} className="text-muted">
        PID <span className="font-medium tabular-nums text-ink">{pid}</span>
      </span>
      {diUng !== null ? (
        <span className="relative">
          {diUngChiTiet ? (
            <button
              type="button"
              aria-label={`Dị ứng ${diUng}, xem chi tiết`}
              aria-expanded={moDiUng}
              onClick={() => setMoDiUng((open) => !open)}
              className={`${CHIP_DI_UNG} hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ef-do`}
            >
              <TriangleAlert size={14} aria-hidden="true" />
              Dị ứng: {diUng}
            </button>
          ) : (
            <span className={CHIP_DI_UNG}>
              <TriangleAlert size={14} aria-hidden="true" />
              Dị ứng: {diUng}
            </span>
          )}
          {moDiUng && diUngChiTiet && (
            <span className="absolute left-0 top-full z-10 mt-1.5 w-80 max-w-[80vw] rounded-lg border border-gray-300 bg-white p-3 text-xs shadow-lg">
              {diUngChiTiet}
            </span>
          )}
        </span>
      ) : (
        <span className="text-[13px] text-muted">Chưa ghi nhận dị ứng</span>
      )}
      {sinhHieu !== null && (
        <span title={sinhHieuTitle} className="tabular-nums">
          {sinhHieu}
        </span>
      )}
      {children && <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">{children}</div>}
    </div>
  );
}
