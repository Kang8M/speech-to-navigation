"use client";

import { TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { useEform } from "@/client/eform/EformContext";
import { BTN_OUTLINE } from "@/client/eform/fields";
import { goNhanhThuoc } from "@/shared/eform/go-nhanh-thuoc";
import { apSoNgayChung, laSoNgayHopLe } from "@/shared/eform/so-ngay-chung";
import { GoiYTheoChanDoan } from "@/client/eform/GoiYTheoChanDoan";
import { TimDanhMuc } from "@/client/eform/TimDanhMuc";
import { dienCachDung, NHAN_NGUON_CACH_DUNG, type NguonCachDung } from "@/shared/eform/cach-dung-lan-truoc";
import type { DongThuoc } from "@/shared/eform/dien-phieu";
import { canChonLaiThuoc, chuanHoaNguonThuoc, moTaLieu, nhanThuoc, tongSoLuong } from "@/shared/eform/don-thuoc";
import { trungDiUng } from "@/shared/eform/di-ung";
import type { CatalogItem } from "@/shared/types";

const CELL = "w-full rounded-md border border-ef-vien bg-white px-2 py-1 text-[13px] outline-none focus:border-ef-xanh focus:ring-2 focus:ring-ef-xanh/20";

type Cot = { key: "duong_dung" | "lieu_moi_lan" | "so_lan_ngay" | "thoi_diem" | "so_ngay"; nhan: string; rong: string };

/** Cột trước và sau ô "Khi cần" */
const COT_TRUOC: Cot[] = [
  { key: "lieu_moi_lan", nhan: "Liều/lần", rong: "w-20" },
  { key: "duong_dung", nhan: "Đường dùng", rong: "w-24" },
];
const COT_SAU: Cot[] = [
  { key: "so_lan_ngay", nhan: "Lần/ngày", rong: "w-16" },
  { key: "thoi_diem", nhan: "Thời điểm", rong: "w-24" },
  { key: "so_ngay", nhan: "Số ngày", rong: "w-16" },
];

/** Màn kê đơn theo OH: danh sách thuốc dạng bảng, tổng số lượng tự tính, cảnh báo trùng dị ứng */
export function DonThuocTab({ rows, onChange, khongKeDon, onKhongKeDon }: { rows: DongThuoc[]; onChange: (rows: DongThuoc[]) => void; khongKeDon: boolean; onKhongKeDon: (checked: boolean) => void }) {
  const { data, get, append, notify } = useEform();
  const thuoc = data.danhMuc.thuoc;
  const diUng = data.ca.canh_bao_di_ung;

  /** Thuốc có ô cách dùng được điền sẵn (theo lần trước hoặc dạng thuốc), chưa bị bác sĩ sửa; khoá là mã thuốc */
  const [dauDienSan, setDauDienSan] = useState<Record<string, NguonCachDung>>({});
  const DAU_CACH_DUNG = ["duong_dung", "lieu_moi_lan", "khi_can", "so_lan_ngay", "thoi_diem", "so_ngay"];

  const update = (index: number, patch: Partial<DongThuoc>) => {
    const ma = rows[index]?.ma;
    if (ma && dauDienSan[ma] && Object.keys(patch).some((k) => DAU_CACH_DUNG.includes(k))) {
      setDauDienSan((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== ma)));
    }
    onChange(
      rows.map((row, i) =>
        i === index ? { ...row, ...patch, nguon: row.nguon === "bs" ? "bs" : "sua", ung_vien: patch.ma ? [] : row.ung_vien } : row,
      ),
    );
  };

  /** Chọn lại thuốc cho dòng chưa khớp: điền thêm các ô cách dùng đang trống theo lần trước */
  const chonLai = (index: number, item: CatalogItem) => {
    const { patch, nguon } = dienCachDung(item, data.thoiQuen, rows[index]);
    update(index, { ...chon(item), ...patch });
    if (nguon) setDauDienSan((prev) => ({ ...prev, [item.ma]: nguon }));
  };

  /** Số ngày chung cả đơn (chỉ trên màn hình, không lưu hồ sơ): dòng nào trống số ngày thì nhận số này, kể cả dòng thêm sau */
  const [ngayChung, setNgayChung] = useState("");
  const doiNgayChung = (value: string) => {
    const moi = value.replace(/\D/g, "").slice(0, 3);
    onChange(apSoNgayChung(rows, moi, ngayChung));
    setNgayChung(moi);
  };
  const themDong = (moi: DongThuoc[]) => onChange(apSoNgayChung([...rows, ...moi], ngayChung));

  const [goNhanh, setGoNhanh] = useState("");
  const [loiGoNhanh, setLoiGoNhanh] = useState("");
  /** Enter ở ô Gõ nhanh: tách một dòng thuốc bằng quy tắc; không khớp thuốc nào thì báo lỗi, không thêm dòng */
  const themGoNhanh = () => {
    const kq = goNhanhThuoc(goNhanh, thuoc, data.vietTat, data.thoiQuen);
    if (!kq.ok) { setLoiGoNhanh(kq.loi); return; }
    setLoiGoNhanh("");
    setGoNhanh("");
    if (kq.nguonCachDung && kq.dong.ma) setDauDienSan((prev) => ({ ...prev, [kq.dong.ma]: kq.nguonCachDung! }));
    themDong([kq.dong]);
  };

  const chon = (item: CatalogItem): Partial<DongThuoc> => ({ ma: item.ma, ten: item.ten, ham_luong: item.ham_luong ?? "" });

  const add = (item: CatalogItem) => {
    const { patch, nguon } = dienCachDung(item, data.thoiQuen);
    if (nguon) setDauDienSan((prev) => ({ ...prev, [item.ma]: nguon }));
    themDong([
      { ...chon(item), duong_dung: "", lieu_moi_lan: "", khi_can: false, so_lan_ngay: "", thoi_diem: "", so_ngay: "", so_luong_ke: "", ghi_chu: "", ...patch, nguon: "bs", ung_vien: [] } as DongThuoc,
    ]);
  };

  return (
    <section className="rounded-lg border border-ef-vien bg-white text-[13px]">
      <div className="flex flex-wrap items-center gap-2 border-b border-ef-vien px-4 py-2">
        <span className="font-semibold text-ef-dam">Kê đơn ngoại trú</span>
        {diUng && <span className="ml-auto rounded-full bg-ef-do px-2.5 py-0.5 text-xs font-semibold text-white">Dị ứng: {diUng}</span>}
      </div>

      <div className="space-y-3 p-4">
        <GoiYTheoChanDoan
          moSan
          rows={rows}
          lay={(mau) => mau.donThuoc}
          moTa={(row) => moTaLieu(row, data.canhBao)}
          canhBao={(row) =>
            trungDiUng(row.ten, thuoc.find((t) => t.ma === row.ma), diUng)
              ? `Bệnh nhân dị ứng ${diUng}: thuốc cùng nhóm, không tích sẵn.`
              : null
          }
          onAdd={(moi) => themDong(chuanHoaNguonThuoc(moi))}
          phuTro={(mau) => {
            if (!mau.loiDan) return null;
            const daChen = get("loi_dan").value.includes(mau.loiDan);
            return (
              <div className="mt-1.5 flex flex-wrap items-start gap-2 border-t border-ef-vien/70 pt-1.5 text-xs">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">Lời dặn mẫu:</span> {mau.loiDan}
                </span>
                <button
                  type="button"
                  className={BTN_OUTLINE}
                  disabled={daChen}
                  onClick={() => {
                    append("loi_dan", mau.loiDan, "ai");
                    notify("Đã chèn lời dặn mẫu vào ô Lời dặn & theo dõi ở tab Phiếu khám.");
                  }}
                >
                  {daChen ? "Đã chèn" : "Chèn vào Lời dặn"}
                </button>
              </div>
            );
          }}
        />

        <div>
          <label className="mb-1 block font-semibold text-ef-chu" htmlFor="go-nhanh-thuoc">Gõ nhanh</label>
          <input
            id="go-nhanh-thuoc"
            value={goNhanh}
            onChange={(e) => { setGoNhanh(e.target.value); setLoiGoNhanh(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); themGoNhanh(); } }}
            placeholder="para 1v x3 sau ăn 5n, rồi Enter để thêm một dòng"
            className={CELL}
            aria-describedby={loiGoNhanh ? "go-nhanh-thuoc-loi" : undefined}
          />
          {loiGoNhanh && <p id="go-nhanh-thuoc-loi" role="alert" className="mt-1 text-xs font-semibold text-ef-do">{loiGoNhanh}</p>}
        </div>

        <div>
          <span className="mb-1 block font-semibold text-ef-chu">Tìm thuốc</span>
          <TimDanhMuc
            items={thuoc}
            vietTat={data.vietTat}
            onPick={add}
            ariaLabel="Tìm thuốc"
            placeholder={`Gõ tên thuốc, hoạt chất hoặc số đăng ký (${thuoc.length} thuốc)…`}
            className={CELL}
          />
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-ef-dam">Đơn thuốc – {rows.length} thuốc</h3>
          <label className="mb-1 flex items-center gap-2 px-2 py-1.5 font-semibold text-ef-chu" title={rows.length > 0 ? "Xóa hết thuốc trong đơn mới chọn được" : undefined}>
            <input type="checkbox" checked={khongKeDon && rows.length === 0} disabled={rows.length > 0} onChange={(e) => onKhongKeDon(e.target.checked)} className="size-4 accent-ef-xanh" />
            Không kê đơn thuốc
          </label>
          <label className="mb-1 flex items-center gap-2 px-2 py-1.5 font-semibold text-ef-chu" title="Điền số ngày cho mọi dòng còn trống, kể cả thuốc thêm sau. Dòng đã có số ngày khác thì giữ nguyên.">
            Số ngày cho cả đơn
            <input
              inputMode="numeric"
              aria-label="Số ngày cho cả đơn"
              value={ngayChung}
              onChange={(e) => doiNgayChung(e.target.value)}
              className={`${CELL} w-16 text-center`}
            />
            {ngayChung && !laSoNgayHopLe(ngayChung) && <span className="text-xs font-normal text-ef-do">Nhập số ngày lớn hơn 0</span>}
          </label>
          {rows.length === 0 && <p className="px-2 py-3 text-ef-phu">Chưa có thuốc. Tìm ở trên hoặc chọn từ gợi ý theo chẩn đoán.</p>}
          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-ef-vien">
              <table className="w-full min-w-[56rem] border-collapse">
                <thead>
                  <tr className="bg-ef-nen text-left text-xs font-semibold text-ef-phu">
                    <th className="border-b border-ef-vien px-2.5 py-1.5">Thuốc</th>
                    {COT_TRUOC.map((cot) => (
                      <th key={cot.key} className={`${cot.rong} border-b border-ef-vien px-2.5 py-1.5`}>
                        {cot.nhan}
                      </th>
                    ))}
                    <th className="w-14 border-b border-ef-vien px-2.5 py-1.5 text-center" title="Thuốc dùng khi đau, khi sốt: lần/ngày là số lần tối đa, có thể để trống">
                      Khi cần
                    </th>
                    {COT_SAU.map((cot) => (
                      <th key={cot.key} className={`${cot.rong} border-b border-ef-vien px-2.5 py-1.5`}>
                        {cot.nhan}
                      </th>
                    ))}
                    <th className="w-20 border-b border-ef-vien px-2.5 py-1.5">Tổng SL</th>
                    <th className="border-b border-ef-vien px-2.5 py-1.5">Ghi chú</th>
                    <th className="w-10 border-b border-ef-vien px-2.5 py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const item = thuoc.find((t) => t.ma === row.ma);
                    const tuTinh = tongSoLuong({ ...row, so_luong_ke: "" }, data.canhBao);
                    const oNhap = (cot: Cot) => (
                      <td key={cot.key} className="border-b border-ef-vien px-2.5 py-1.5">
                        <input
                          aria-label={`${cot.nhan}${cot.key === "so_lan_ngay" && row.khi_can ? " tối đa" : ""} ${row.ten}`}
                          value={row[cot.key]}
                          placeholder={cot.key === "so_lan_ngay" && row.khi_can ? "tối đa" : undefined}
                          onChange={(e) => update(index, { [cot.key]: e.target.value })}
                          className={CELL}
                        />
                      </td>
                    );
                    const diUngTrung = trungDiUng(row.ten, item, diUng);
                    return (
                      <tr key={`${row.ma}-${index}`} className={`align-top ${row.nguon === "xem" ? "bg-xem-nhat [&>td:first-child]:shadow-[inset_3px_0_0_var(--xem)]" : row.nguon === "ai" ? "bg-tim-nhat [.gon_&]:bg-transparent [&>td:first-child]:shadow-[inset_3px_0_0_var(--ai_tim)]" : ""}`}>
                        <td className="border-b border-ef-vien px-2.5 py-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold">{row.ten}</span>
                            <span>{row.ham_luong}</span>
                            {nhanThuoc(row) && (
                              <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-px text-xs font-semibold ${row.nguon === "xem" ? "bg-xem-nhat text-xem ring-1 ring-xem/40" : "bg-ef-dam/10 text-ef-dam"}`}>
                                {nhanThuoc(row)}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-ef-phu">{row.ma || "Chưa có mã"}</div>
                          {row.ma && dauDienSan[row.ma] && (
                            <div className="text-[11px] text-ef-phu" title="Các ô cách dùng được điền sẵn, sửa như thường">
                              cách dùng {NHAN_NGUON_CACH_DUNG[dauDienSan[row.ma]]}
                            </div>
                          )}
                          {diUngTrung && (
                            <p role="alert" className="mt-0.5 text-xs font-semibold text-ef-do">
                              <TriangleAlert className="inline size-[1em] align-[-0.125em]" /> Bệnh nhân dị ứng {diUng}: thuốc này cùng nhóm, cần cân nhắc.
                            </p>
                          )}
                          {canChonLaiThuoc(row) && (
                            <div className="mt-1.5">
                              <TimDanhMuc
                                items={thuoc}
                                vietTat={data.vietTat}
                                goiY={row.ung_vien}
                                onPick={(picked) => chonLai(index, picked)}
                                ariaLabel={`Chọn lại thuốc cho "${row.ten}"`}
                                placeholder="Chưa khớp danh mục – chọn hoặc gõ để tìm đúng thuốc…"
                                className={`${CELL} border-xem/60`}
                              />
                            </div>
                          )}
                        </td>
                        {COT_TRUOC.map(oNhap)}
                        <td className="border-b border-ef-vien px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Dùng khi cần ${row.ten}`}
                            checked={Boolean(row.khi_can)}
                            onChange={(e) => update(index, { khi_can: e.target.checked })}
                            className="mt-1.5 size-4 accent-ef-xanh"
                          />
                        </td>
                        {COT_SAU.map(oNhap)}
                        <td className="border-b border-ef-vien bg-ef-nen px-2.5 py-1.5" title="Để trống thì tự tính: liều × lần/ngày × số ngày">
                          <input
                            aria-label={`Tổng số lượng ${row.ten}`}
                            inputMode="numeric"
                            value={row.so_luong_ke ?? ""}
                            placeholder={tuTinh === null ? (row.khi_can ? "nhập" : "–") : String(tuTinh)}
                            onChange={(e) => update(index, { so_luong_ke: e.target.value })}
                            className={`${CELL} text-center tabular-nums ${!row.so_luong_ke && tuTinh !== null ? "placeholder:font-medium placeholder:text-ef-chu" : ""} ${row.khi_can && !row.so_luong_ke && tuTinh === null ? "border-xem/60" : ""}`}
                          />
                          {!row.so_luong_ke && tuTinh !== null && <span className="block text-center text-[10px] leading-tight text-ef-phu">tự tính</span>}
                        </td>
                        <td className="border-b border-ef-vien px-2.5 py-1.5">
                          <input
                            aria-label={`Ghi chú ${row.ten}`}
                            value={row.ghi_chu}
                            onChange={(e) => update(index, { ghi_chu: e.target.value })}
                            className={CELL}
                          />
                        </td>
                        <td className="border-b border-ef-vien px-2.5 py-1.5 text-center">
                          <button
                            type="button"
                            aria-label={`Bỏ ${row.ten}`}
                            onClick={() => onChange(rows.filter((_, i) => i !== index))}
                            className="rounded px-1 text-ef-do hover:bg-ef-do-nhat"
                          >
                            <X className="size-3.5" aria-hidden />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex items-center border-t border-ef-vien pt-3">
          <span className="font-semibold text-ef-chu">Tổng số: {rows.length} thuốc</span>
          <button type="button" className={`${BTN_OUTLINE} ml-auto`} onClick={() => onChange([])} disabled={rows.length === 0}>
            Xóa toàn bộ đơn
          </button>
        </div>
      </div>
    </section>
  );
}
