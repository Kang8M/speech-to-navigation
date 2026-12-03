// Gõ tắt một dòng thuốc ("para 1v x3 sau ăn 5n"): bộ tách bằng quy tắc, không gọi AI.
// Mã thuốc chỉ đến từ code khớp danh mục (searchCatalog). Không chắc thuốc nào thì để bác sĩ chọn (nguon "xem"), không đoán.
// Phần gõ luôn thắng; ô còn trống được lấp theo lần kê trước của bác sĩ (dienCachDung).
import { searchCatalog } from "../match";
import { normalizeVi } from "../normalize";
import type { CatalogItem, VietTat } from "../types";
import { dienCachDung, type NguonCachDung } from "./cach-dung-lan-truoc";
import type { DongThuoc } from "./dien-phieu";
import type { DonDaKe } from "./thoi-quen";

export type KetQuaGoNhanh =
  | { ok: true; dong: DongThuoc; nguonCachDung: NguonCachDung | null }
  | { ok: false; loi: string };

type CachDung = Pick<DongThuoc, "lieu_moi_lan" | "khi_can" | "so_lan_ngay" | "thoi_diem" | "so_ngay">;

const KHONG_CHU = "(?<![\\p{L}\\p{N}])";
const KHONG_CHU_SAU = "(?![\\p{L}\\p{N}])";
const re = (nguon: string) => new RegExp(`${KHONG_CHU}(?:${nguon})${KHONG_CHU_SAU}`, "iu");

/** Lấy phần khớp đầu tiên ra khỏi chuỗi; trả về nhóm bắt được và chuỗi còn lại */
function lay(text: string, mau: RegExp): { found: RegExpMatchArray | null; con: string } {
  const found = text.match(mau);
  if (!found || found.index === undefined) return { found: null, con: text };
  return { found, con: `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}` };
}

const DON_VI_LIEU: Record<string, string> = { v: "viên", viên: "viên", nang: "nang", nhát: "nhát", xịt: "xịt", giọt: "giọt", gói: "gói", ml: "ml", ống: "ống" };

function thoiDiem(text: string): { value: string; con: string } {
  let con = text;
  const buoi: string[] = [];
  for (const [mau, ten] of [["sáng", "sáng"], ["trưa", "trưa"], ["chiều", "chiều"], ["tối", "tối"]] as const) {
    const r = lay(con, re(mau));
    if (r.found) { buoi.push(ten); con = r.con; }
  }
  let ngu = "";
  for (const [mau, ten] of [["sau ăn", "sau ăn"], ["trước ăn", "trước ăn"], ["trước khi ngủ", "trước khi ngủ"]] as const) {
    const r = lay(con, re(mau));
    if (r.found) { ngu = ten; con = r.con; break; }
  }
  const ds = buoi.join(", ");
  let value = "";
  if (buoi.length > 0 && ngu) value = buoi.length === 1 ? `${ngu} ${ds}` : `${ds} ${ngu}`;
  else if (buoi.length === 1) value = `buổi ${ds}`;
  else value = ds || ngu;
  return { value: value ? value[0].toUpperCase() + value.slice(1) : "", con };
}

/** Tách phần cách dùng; con là chữ còn lại (tên thuốc, hàm lượng) */
export function tachCachDung(input: string): { cach: Partial<CachDung>; con: string } {
  let con = input.normalize("NFC").toLowerCase();
  const cach: Partial<CachDung> = {};

  const kc = lay(con, re("kc|khi cần"));
  if (kc.found) { cach.khi_can = true; con = kc.con; }

  const ngay = lay(con, re("(\\d+)\\s*(?:n|ngày)"));
  if (ngay.found) { cach.so_ngay = ngay.found[1]; con = ngay.con; }

  const lan = lay(con, re("x\\s*(\\d+)(?:\\s*l|\\s*lần)?|(\\d+)\\s*(?:l|lần)(?:\\s*/\\s*ngày)?"));
  if (lan.found) { cach.so_lan_ngay = lan.found[1] ?? lan.found[2]; con = lan.con; }

  const lieu = lay(con, re(`(\\d+(?:[.,]\\d+)?(?:/\\d+)?)\\s*(${Object.keys(DON_VI_LIEU).join("|")})`));
  if (lieu.found) { cach.lieu_moi_lan = `${lieu.found[1].replace(".", ",")} ${DON_VI_LIEU[lieu.found[2]]}`; con = lieu.con; }

  const td = thoiDiem(con);
  if (td.value) cach.thoi_diem = td.value;
  return { cach, con: td.con.replace(/[,;]/g, " ").replace(/\s+/g, " ").trim() };
}

/** Tên thuốc còn lại có thể kèm số hàm lượng ("para 500", "para 500mg"): tách số đó ra để chọn đúng hàm lượng */
function tachHamLuong(con: string): { ten: string; hamLuong: string } {
  const found = con.match(/(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)\s*(?:mg|g|mcg|ml|%)?\s*$/u);
  if (!found || found.index === undefined) return { ten: con, hamLuong: "" };
  return { ten: con.slice(0, found.index).trim(), hamLuong: found[1].replace(",", ".") };
}

/** Đơn vị liều đã gõ → từ khoá trong dạng bào chế của danh mục (đã bỏ dấu) */
const DANG_THEO_DON_VI: Record<string, string[]> = {
  viên: ["vien"], nang: ["nang"], gói: ["goi"], giọt: ["nho"], nhát: ["xit"], xịt: ["xit"], ml: ["siro", "dung dich", "hon dich"],
};

const coHamLuong = (item: CatalogItem, so: string) =>
  new RegExp(`(?<![0-9.])${so.replace(".", "\\.")}(?![0-9.])`).test(normalizeVi(item.ham_luong ?? ""));

/** Tách một câu gõ tắt thành một dòng thuốc. Không khớp được thuốc nào thì ok = false và không thêm dòng. */
export function goNhanhThuoc(text: string, thuoc: CatalogItem[], vietTat: VietTat, lichSu: DonDaKe[]): KetQuaGoNhanh {
  if (!text.trim()) return { ok: false, loi: "Chưa gõ gì." };
  const { cach, con } = tachCachDung(text);
  const { ten, hamLuong } = tachHamLuong(con);
  if (!ten) return { ok: false, loi: "Không thấy tên thuốc trong câu vừa gõ." };

  let ungVien = searchCatalog(ten, thuoc, vietTat, 20).filter((r) => r.closeName).map((r) => r.item);
  if (ungVien.length === 0) return { ok: false, loi: `Không khớp thuốc nào trong danh mục với "${ten}".` };
  if (hamLuong) {
    const theoHamLuong = ungVien.filter((item) => coHamLuong(item, hamLuong));
    if (theoHamLuong.length > 0) ungVien = theoHamLuong;
  }

  const donVi = cach.lieu_moi_lan?.split(" ").pop() ?? "";
  if (ungVien.length > 1 && DANG_THEO_DON_VI[donVi]) {
    const theoDang = ungVien.filter((item) => DANG_THEO_DON_VI[donVi].some((k) => normalizeVi(item.dang_bao_che ?? "").includes(k)));
    if (theoDang.length > 0) ungVien = theoDang;
  }

  const trong = { duong_dung: "", lieu_moi_lan: "", khi_can: false, so_lan_ngay: "", thoi_diem: "", so_ngay: "", so_luong_ke: "", ghi_chu: "" };
  const daGo = { ...trong, ...cach };
  if (ungVien.length > 1) {
    // Còn mơ hồ (cùng tên khác hàm lượng, hoặc nhiều thuốc gần giống): bác sĩ chọn, phần đã gõ vẫn giữ
    return { ok: true, nguonCachDung: null, dong: { ...daGo, ma: "", ten: ungVien[0].ten, ham_luong: "", nguon: "xem", ung_vien: ungVien } };
  }
  const item = ungVien[0];
  const { patch, nguon } = dienCachDung(item, lichSu, { ...cach, duong_dung: "" });
  return {
    ok: true,
    nguonCachDung: nguon,
    dong: { ...daGo, ...patch, ma: item.ma, ten: item.ten, ham_luong: item.ham_luong ?? "", nguon: "bs", ung_vien: [] },
  };
}
