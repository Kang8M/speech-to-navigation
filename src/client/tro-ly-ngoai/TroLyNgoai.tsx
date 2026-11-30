"use client";

import { useState } from "react";
import { BongBong } from "@/client/eform/BongBong";
import { hieuLenh, huongDan, type CaTrongLich, type HanhDong, type NguCanhLenh } from "@/shared/tro-ly-ngoai/lenh";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tim";
const CHIP = `rounded-full border border-tim-vien bg-tim-nhat px-2.5 py-1 text-left text-[13px] text-tim hover:bg-white ${FOCUS}`;

interface Props {
  /** Gọi lúc gửi để lấy dữ liệu mới nhất (homNay tính lúc đó) */
  nguCanh: () => NguCanhLenh;
  /** Làm việc bằng thao tác sẵn có của trang; trả chuỗi thì chuỗi đó thay lời báo (ví dụ lỗi) */
  thucHien: (h: HanhDong) => string | void;
}

type PhanHoi =
  | { loai: "lam"; loiBao: string }
  | { loai: "chon_ca"; loiBao: string; cacCa: CaTrongLich[] }
  | { loai: "giup" }
  | { loai: "khong_hieu"; loiBao: string; goiY: string[] };

/** Bong bóng Trợ lý ở trang ngoài (Lịch khám, màn lượt khám): gõ một câu, Trợ lý làm thay bằng thao tác sẵn có. Chạy trên máy, không gọi LLM. */
export function TroLyNgoai({ nguCanh, thucHien }: Props) {
  const [cau, setCau] = useState("");
  const [phanHoi, setPhanHoi] = useState<PhanHoi | null>(null);
  const [trang, setTrang] = useState(() => nguCanh().trang);

  const hd = huongDan(trang);

  function gui(text: string) {
    const t = text.trim();
    if (t === "") return;
    const nc = nguCanh();
    setTrang(nc.trang);
    const kq = hieuLenh(t, nc);
    if (kq.loai === "lam") {
      const loi = thucHien(kq.hanhDong);
      setPhanHoi({ loai: "lam", loiBao: typeof loi === "string" && loi !== "" ? loi : kq.loiBao });
      setCau("");
    } else if (kq.loai === "chon_ca") {
      setPhanHoi({ loai: "chon_ca", loiBao: kq.loiBao, cacCa: kq.cacCa });
    } else if (kq.loai === "giup") {
      setPhanHoi({ loai: "giup" });
      setCau("");
    } else {
      setPhanHoi({ loai: "khong_hieu", loiBao: kq.loiBao, goiY: kq.goiY });
    }
  }

  function chonCa(ca: CaTrongLich) {
    const loi = thucHien({ loai: "mo_ca", id: ca.id });
    setPhanHoi({ loai: "lam", loiBao: typeof loi === "string" && loi !== "" ? loi : `Mở ca ${ca.gio} · ${ca.ten}` });
    setCau("");
  }

  const chips = (cacCau: string[]) => (
    <div className="flex flex-wrap gap-1.5">
      {cacCau.map((c) => (
        <button key={c} type="button" className={CHIP} onClick={() => gui(c)}>
          {c}
        </button>
      ))}
    </div>
  );

  const danhSachViec = (
    <>
      <div className="text-ef-chu">
        <p className="font-medium">Bạn có thể:</p>
        <ul className="mt-1 list-disc pl-5 text-ef-phu">
          {hd.viec.map((v) => (
            <li key={v}>{v}</li>
          ))}
        </ul>
      </div>
      {chips(hd.viDu)}
    </>
  );

  return (
    <BongBong dangGhi={false} nhan="Trợ lý">
      <p className="text-ef-chu">Chào bác sĩ, gõ một câu, tôi làm thay bác sĩ.</p>
      {(phanHoi === null || phanHoi.loai === "lam" || phanHoi.loai === "giup") && danhSachViec}
      {phanHoi?.loai === "lam" && (
        <p role="status" className="rounded-md bg-tim-nhat px-3 py-2 text-ef-chu">
          {phanHoi.loiBao}
        </p>
      )}
      {phanHoi?.loai === "chon_ca" && (
        <div className="flex flex-col gap-1.5">
          <p role="status" className="text-ef-chu">
            {phanHoi.loiBao}
          </p>
          {phanHoi.cacCa.map((ca) => (
            <button key={ca.id} type="button" className={`${CHIP} rounded-md`} onClick={() => chonCa(ca)}>
              {ca.gio} · {ca.ten}
            </button>
          ))}
        </div>
      )}
      {phanHoi?.loai === "khong_hieu" && (
        <div className="flex flex-col gap-1.5">
          <p role="status" className="text-ef-chu">
            {phanHoi.loiBao}
          </p>
          {phanHoi.goiY.length > 0 && chips(phanHoi.goiY)}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          gui(cau);
        }}
      >
        <input
          type="text"
          value={cau}
          onChange={(e) => setCau(e.target.value)}
          onKeyDown={(e) => {
            // Đang gõ dở bằng bộ gõ tiếng Việt thì Enter chỉ chốt chữ, chưa gửi
            if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
          }}
          aria-label="Câu lệnh cho Trợ lý"
          placeholder="Ví dụ: mở ca 8h30"
          autoComplete="off"
          className={`min-w-0 flex-1 rounded-lg border border-ef-vien bg-white px-3 py-2 text-[13px] text-ef-chu placeholder:text-ef-phu/80 focus:border-tim focus-visible:outline-2 focus-visible:outline-tim`}
        />
        <button
          type="submit"
          disabled={cau.trim() === ""}
          className={`rounded-lg bg-tim px-3 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50 ${FOCUS}`}
        >
          Gửi
        </button>
      </form>
    </BongBong>
  );
}
