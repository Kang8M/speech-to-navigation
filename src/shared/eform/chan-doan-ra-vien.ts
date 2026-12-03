// Chẩn đoán ban đầu tự chép xuống chẩn đoán ra viện để bác sĩ không phải gõ lại.
// Không lưu cờ "tự chép": ra viện còn đi theo ban đầu khi nó đang trống hoặc đang đúng bằng ban đầu trước khi đổi.
// Bác sĩ đã sửa tay ra viện (khác ban đầu cũ, không trống) thì không bị đè.
import type { Truong } from "./types";

const O_BAN_DAU = ["icd_ban_dau", "mo_ta_ban_dau"] as const;
const O_RA_VIEN = ["icd_ra_vien", "mo_ta_ra_vien"] as const;

const giaTri = (fields: Record<string, Truong>, id: string) => fields[id]?.value ?? "";

/** Gọi sau khi một ô đổi: `truoc` là phiếu trước khi đổi, `sau` là phiếu sau khi đổi (chưa chép). Trả lại `sau` nếu không có gì để chép. */
export function dongBoChanDoanRaVien(truoc: Record<string, Truong>, sau: Record<string, Truong>): Record<string, Truong> {
  if (O_BAN_DAU.every((id) => giaTri(truoc, id) === giaTri(sau, id))) return sau;
  const raVienTrong = O_RA_VIEN.every((id) => giaTri(sau, id) === "");
  const raVienTheoBanDau = O_BAN_DAU.every((id, i) => giaTri(sau, O_RA_VIEN[i]) === giaTri(truoc, id));
  if (!raVienTrong && !raVienTheoBanDau) return sau;
  const ketQua = { ...sau };
  O_BAN_DAU.forEach((id, i) => {
    const value = giaTri(sau, id);
    ketQua[O_RA_VIEN[i]] = { value, nguon: value ? "bs" : null };
  });
  return ketQua;
}
