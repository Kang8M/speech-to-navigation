// AI soạn nháp đơn thuốc từ lời bác sĩ, và tự điền chỉ định/đơn theo thói quen khi có ICD chính (quy tắc 8: AI giúp, bác sĩ quyết định).
// Hàm thuần, không gọi mạng. Mã thuốc chỉ đến từ code khớp danh mục (goNhanhThuoc → searchCatalog), không bao giờ từ AI (quy tắc 3).
import type { CatalogItem, VietTat } from "../types";
import type { AiOutput } from "../clinical/types";
import type { DongChiDinh, DongThuoc } from "./dien-phieu";
import { goNhanhThuoc, tachCachDung } from "./go-nhanh-thuoc";
import { khoaDong } from "./goi-y";
import { goiYThoiQuen, hayKe, type DonDaKe } from "./thoi-quen";

/** Câu gõ nhanh chuẩn từ lời bác sĩ: tên thuốc rồi từng phần cách dùng đã tách, để phần chữ thừa ("mỗi lần", "ngày") không lẫn vào tên thuốc */
function cauGoNhanh(ten: string, cachDung: string | null): string {
  const { cach } = tachCachDung(cachDung ?? "");
  return [ten, cach.lieu_moi_lan, cach.so_lan_ngay && `x${cach.so_lan_ngay}`, cach.thoi_diem?.toLowerCase(), cach.so_ngay && `${cach.so_ngay}n`, cach.khi_can && "kc"]
    .filter(Boolean)
    .join(" ");
}

const trungDong = (row: DongThuoc, daCo: DongThuoc[]) => daCo.some((c) => (row.ma && c.ma === row.ma) || c.ten.trim().toLowerCase() === row.ten.trim().toLowerCase());

/**
 * Dòng thuốc AI trích từ lời bác sĩ → dòng đơn nháp. Một thuốc khớp rõ: có mã, nguồn "ai". Nhiều ứng viên hoặc không khớp: nguồn "xem",
 * bác sĩ chọn lại (không đoán). Dòng đã có trong đơn (cùng mã hoặc cùng tên) bị bỏ qua. Tất cả mang cờ tu_ai.
 * Tham số lịch sử giữ để khỏi đổi chỗ gọi nhưng không dùng: AI không lấy cách dùng từ lần kê trước.
 */
export function soanDongThuocTuAi(
  items: NonNullable<AiOutput["don_thuoc"]>["items"] | undefined,
  thuoc: CatalogItem[],
  vietTat: VietTat,
  _lichSu: DonDaKe[],
  thuocHienTai: DongThuoc[],
): { them: DongThuoc[]; boQua: number } {
  const them: DongThuoc[] = [];
  let boQua = 0;
  for (const item of items ?? []) {
    const ten = item.ten_thuoc.trim();
    if (!ten) continue;
    // Dòng AI chỉ mang cách dùng bác sĩ đã nói: KHÔNG điền liều/số ngày từ lần kê trước (lichSu để rỗng). Phần chưa nói để trống, lỗi "thiếu liều" hiện ra như thường.
    const kq = goNhanhThuoc(cauGoNhanh(ten, item.cach_dung), thuoc, vietTat, []);
    let dong: DongThuoc;
    if (kq.ok) {
      dong = { ...kq.dong, nguon: kq.dong.ma ? "ai" : "xem", tu_ai: true };
    } else {
      // Không khớp thuốc nào trong danh mục: vẫn giữ dòng để bác sĩ thấy điều mình vừa nói, chưa có mã
      const { cach } = tachCachDung(item.cach_dung ?? "");
      dong = { ma: "", ten, ham_luong: "", duong_dung: "", lieu_moi_lan: cach.lieu_moi_lan ?? "", khi_can: cach.khi_can ?? false, so_lan_ngay: cach.so_lan_ngay ?? "", thoi_diem: cach.thoi_diem ?? "", so_ngay: cach.so_ngay ?? "", so_luong_ke: "", ghi_chu: "", nguon: "xem", ung_vien: [], tu_ai: true };
    }
    if (trungDong(dong, [...thuocHienTai, ...them])) { boQua += 1; continue; }
    them.push(dong);
  }
  return { them, boQua };
}

/** Dòng thuốc AI soạn mà bác sĩ chưa xem (đã có mã; dòng chưa có mã đã nằm trong lỗi đơn thuốc): đếm cho nhắc trước khi In/Hoàn tất */
export function demThuocAiChuaXem(rows: DongThuoc[]): DongThuoc[] {
  return rows.filter((row) => row.ma && (row.nguon === "ai" || (row.nguon === "xem" && row.tu_ai)));
}

/** Dòng chỉ định AI soạn từ lời bác sĩ mà chưa xem (có mã do code khớp danh mục, còn nguồn "ai" hoặc "xem" kèm cờ tu_ai): đếm cho nhắc trước khi In/Hoàn tất */
export function demChiDinhAiChuaXem(rows: DongChiDinh[]): DongChiDinh[] {
  return rows.filter((row) => row.ma && !row.thoi_quen && (row.nguon === "ai" || (row.nguon === "xem" && row.tu_ai)));
}

/** Dòng (thuốc hoặc chỉ định) tự điền theo thói quen mà bác sĩ chưa xem: còn nguồn "xem". Sửa dòng thì nguồn thành "sua", hết bị nhắc. */
export function demThoiQuenChuaXem<T extends { nguon: string; thoi_quen?: boolean }>(rows: T[]): T[] {
  return rows.filter((row) => row.thoi_quen && row.nguon === "xem");
}

/**
 * Tự điền theo thói quen khi có ICD chính: bộ chỉ định và thuốc bác sĩ hay kê (từ một nửa số lần trở lên) cho ICD đó.
 * Chỉ điền phần đang trống (chỉ định trống thì điền chỉ định, đơn trống thì điền thuốc), không trùng dòng đã có,
 * thuốc bác sĩ vừa nói (thuocMoiNoi) được ưu tiên: không thêm bản thói quen trùng. Dòng mang nguồn "xem" (tô vàng), đơn vẫn chưa duyệt.
 */
export function tuDienThoiQuen(v: {
  maIcdChinh: string[];
  thoiQuen: DonDaKe[];
  danhMuc: { dichVu: CatalogItem[]; thuoc: CatalogItem[] };
  chiDinhHienTai: DongChiDinh[];
  thuocHienTai: DongThuoc[];
  thuocMoiNoi?: DongThuoc[];
}): { chiDinhThem: DongChiDinh[]; thuocThem: DongThuoc[] } {
  const mau = goiYThoiQuen(v.maIcdChinh.slice(0, 1), v.thoiQuen, v.danhMuc)[0];
  if (!mau) return { chiDinhThem: [], thuocThem: [] };
  const daCoChiDinh = new Set(v.chiDinhHienTai.map(khoaDong));
  const chiDinhThem = v.chiDinhHienTai.length > 0 ? [] : mau.chiDinh.filter((row) => hayKe(mau, row) && !daCoChiDinh.has(khoaDong(row))).map((row) => ({ ...row, nguon: "xem" as const, tu_ai: false, thoi_quen: true }));
  const daCoThuoc = [...v.thuocHienTai, ...(v.thuocMoiNoi ?? [])];
  const thuocThem: DongThuoc[] = [];
  if (v.thuocHienTai.length === 0) {
    for (const row of mau.donThuoc) {
      if (!hayKe(mau, row) || trungDong(row, [...daCoThuoc, ...thuocThem])) continue;
      thuocThem.push({ ...row, nguon: "xem", tu_ai: false, thoi_quen: true });
    }
  }
  return { chiDinhThem, thuocThem };
}
