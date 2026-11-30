"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import { ThanhBenhNhan } from "@/client/chung/ThanhBenhNhan";
import { MO_PHONG, useEform } from "@/client/eform/EformContext";
import type { SinhHieu } from "@/shared/eform/types";

interface Props {
  lastEdit: { nguoi: string; luc: string };
  expanded: boolean;
  onToggleExpand: () => void;
}

const dec = (n: number) => String(n).replace(".", ",");

function computeBmi(sinhHieu: SinhHieu): string {
  const metres = sinhHieu.chieu_cao / 100;
  return dec(Number((sinhHieu.can_nang / (metres * metres)).toFixed(1)));
}

/**
 * Thanh bệnh nhân dính của phiếu khám: tên, giới, PID, dị ứng, sinh hiệu một dòng, Xem LSKB.
 * Thông tin phụ dời vào tooltip: sửa lần cuối (cạnh tên), mã lượt khám (PID), nhịp thở/cao/nặng (dòng sinh hiệu).
 * Sinh hiệu (chỉ đọc, từ phiếu điều dưỡng) ở đây để luôn thấy khi cuộn phiếu.
 */
export function EformHeader({ lastEdit, expanded, onToggleExpand }: Props) {
  const { data, notify } = useEform();
  const { ca } = data;
  const sh = ca.sinh_hieu;
  const ToggleIcon = expanded ? Minimize2 : Maximize2;
  const nhanMoRong = expanded ? "Thu hẹp" : "Mở rộng";

  return (
    <ThanhBenhNhan
      hoTen={ca.ho_ten}
      gioiTinh={ca.gioi_tinh}
      pid={ca.pid}
      pidTitle={`Mã lượt khám ${ca.ma_luot_kham}`}
      ghiChuTen={`Sửa lần cuối: ${lastEdit.nguoi}, ${lastEdit.luc}`}
      diUng={ca.canh_bao_di_ung ? ca.canh_bao_di_ung : null}
      diUngChiTiet={ca.lich_su.di_ung.map((row) => (
        <span key={`${row.ngay}-${row.loai_phieu}`} className="block py-0.5 text-ef-chu">
          <span className="tabular-nums text-ef-phu">{row.ngay}</span> {row.loai}: {row.thong_tin}
        </span>
      ))}
      sinhHieu={`M ${sh.mach} · T ${dec(sh.nhiet_do)}°C · HA ${sh.ha_tam_thu}/${sh.ha_tam_truong} · SpO2 ${sh.spo2}% · BMI ${computeBmi(sh)}`}
      sinhHieuTitle={`Sinh hiệu từ phiếu điều dưỡng. Mạch ${sh.mach} lần/phút · Nhiệt độ ${dec(sh.nhiet_do)}°C · Huyết áp ${sh.ha_tam_thu}/${sh.ha_tam_truong} mmHg · SpO2 ${sh.spo2}% · Nhịp thở ${sh.nhip_tho} lần/phút · Chiều cao ${sh.chieu_cao} cm · Cân nặng ${sh.can_nang} kg · BMI tự tính`}
    >
      <details className="relative">
        <summary className="cursor-pointer text-xs text-ef-xanh hover:underline">Đánh giá ban đầu</summary>
        <div className="absolute right-0 top-full z-10 mt-1.5 w-[36rem] max-w-[85vw] rounded-lg border border-ef-vien bg-white p-3 text-xs shadow-lg">
          <div className="mb-1.5 font-semibold text-ef-chu">Đánh giá ban đầu người bệnh ngoại trú thông thường</div>
          <dl className="grid max-h-60 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2">
            {ca.danh_gia_ban_dau.map((item) => (
              <div key={item.nhan} className="flex gap-1">
                <dt className="text-ef-phu">{item.nhan}:</dt>
                <dd className="text-ef-chu">{item.gia_tri}</dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
      <button
        type="button"
        onClick={() => notify(MO_PHONG)}
        className="rounded-md bg-emr-phu px-3 py-1 text-[13px] font-semibold text-white hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emr-day"
      >
        Xem LSKB
      </button>
      <button
        type="button"
        aria-pressed={expanded}
        aria-label={nhanMoRong}
        title={nhanMoRong}
        onClick={onToggleExpand}
        className="rounded p-1 text-ef-xanh hover:bg-ef-nen"
      >
        <ToggleIcon size={16} aria-hidden="true" />
      </button>
    </ThanhBenhNhan>
  );
}
