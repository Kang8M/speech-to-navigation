// Nhớ cách dùng từng thuốc: điền sẵn các ô cách dùng theo lần gần nhất chính bác sĩ đã Lưu đúng mã thuốc đó.
// Chỉ là quy tắc và lịch sử của bác sĩ, không gọi AI; dòng thuốc vẫn do bác sĩ chọn nên nguồn là "bs".
import { normalizeVi } from "../normalize";
import type { CatalogItem } from "../types";
import type { DongThuoc } from "./dien-phieu";
import type { DonDaKe } from "./thoi-quen";

export type NguonCachDung = "lan_truoc" | "dang_bao_che";

type CotCachDung = Pick<DongThuoc, "duong_dung" | "lieu_moi_lan" | "khi_can" | "so_lan_ngay" | "thoi_diem" | "so_ngay">;

export const NHAN_NGUON_CACH_DUNG: Record<NguonCachDung, string> = {
  lan_truoc: "theo lần trước",
  dang_bao_che: "theo dạng thuốc",
};

/** Đường dùng suy từ dạng bào chế của danh mục; chữ giống ô Đường dùng ở dữ liệu mẫu. null khi không suy được */
export function duongDungTheoDangBaoChe(dang: string | undefined): string | null {
  const d = normalizeVi(dang ?? "");
  if (/nho tai/.test(d)) return "Nhỏ tai";
  if (/nho mui/.test(d)) return "Nhỏ mũi";
  if (/xit mui/.test(d)) return "Xịt mũi";
  if (/\b(vien|nang|goi|siro)\b/.test(d)) return "Uống";
  return null;
}

/** Cách dùng của lần Lưu gần nhất có đúng mã thuốc này; không chép số lượng kê và ghi chú */
export function cachDungLanTruoc(ma: string, lichSu: DonDaKe[]): CotCachDung | null {
  if (!ma) return null;
  for (const don of lichSu.toSorted((a, b) => b.thoi_diem.localeCompare(a.thoi_diem))) {
    const row = don.don_thuoc.find((r) => r.ma === ma);
    if (row) {
      return {
        duong_dung: row.duong_dung ?? "", lieu_moi_lan: row.lieu_moi_lan ?? "", khi_can: Boolean(row.khi_can),
        so_lan_ngay: row.so_lan_ngay ?? "", thoi_diem: row.thoi_diem ?? "", so_ngay: row.so_ngay ?? "",
      };
    }
  }
  return null;
}

/**
 * Các ô cần điền cho thuốc vừa chọn: chỉ ô đang trống trong `hienTai` (không đè chữ bác sĩ đã nhập).
 * Có lịch sử thì dùng lịch sử; chưa từng kê thì chỉ suy đường dùng từ dạng bào chế.
 */
export function dienCachDung(
  item: CatalogItem,
  lichSu: DonDaKe[],
  hienTai: Partial<CotCachDung> = {},
): { patch: Partial<CotCachDung>; nguon: NguonCachDung | null } {
  const truoc = cachDungLanTruoc(item.ma, lichSu);
  const goc: Partial<CotCachDung> | null = truoc ?? (() => {
    const duong = duongDungTheoDangBaoChe(item.dang_bao_che);
    return duong ? { duong_dung: duong } : null;
  })();
  if (!goc) return { patch: {}, nguon: null };
  const patch: Partial<CotCachDung> = {};
  for (const [k, v] of Object.entries(goc) as [keyof CotCachDung, string | boolean][]) {
    if (v === "" || v === false) continue;
    if (!hienTai[k]) (patch as Record<string, string | boolean>)[k] = v;
  }
  return { patch, nguon: Object.keys(patch).length > 0 ? (truoc ? "lan_truoc" : "dang_bao_che") : null };
}
