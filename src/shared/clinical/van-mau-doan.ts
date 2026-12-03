// Câu "bình thường" quen dùng của bác sĩ (lấy từ bộ gõ tắt) để AI điền cho ô bác sĩ không nhắc tới, gắn nguồn "doan".
// Chỉ điền ô khám; không bao giờ điền chẩn đoán, ICD, mã, chỉ định, thuốc, số đo. Chạy được ở cả hai phía (TS thuần).
import type { GoTat } from "../eform/go-tat";

/** Văn mẫu là câu bác sĩ tự gõ tắt nên có thể chứa thuốc/liều: bỏ câu giống đơn thuốc */
export const GIONG_DON_THUOC = /(?:\d\s*(?:mg|mcg|µg|ml|viên|gói|ống)\b|\bkê\b|đơn thuốc|(?:uống|dùng|bôi|tiêm|nhỏ|xịt)\s+thuốc)/iu;

/** Đường dẫn trong bản nháp lâm sàng mà AI được phép gắn "doan". Mọi đường dẫn khác bị validator chặn. */
export const DUONG_DAN_DOAN = [
  "/phieu_kham/kham_toan_than",
  "/phieu_kham/kham_khac",
  "/phieu_kham/kham_chuyen_khoa/tai",
  "/phieu_kham/kham_chuyen_khoa/mui",
  "/phieu_kham/kham_chuyen_khoa/vom",
  "/phieu_kham/kham_chuyen_khoa/hong",
] as const;
export type DuongDanDoan = (typeof DUONG_DAN_DOAN)[number];

/** Ô khám của phiếu một dòng (config/forms) được phép "doan" ở luồng LLM cũ; ô còn lại luôn để trống nếu bác sĩ không nói */
export const O_DOAN_PHIEU = ["kham_toan_than", "kham_chuyen_khoa"] as const;

export const laDuongDanDoan = (duongDan: string): duongDan is DuongDanDoan => (DUONG_DAN_DOAN as readonly string[]).includes(duongDan);

/** Gọn câu mẫu: bỏ khoảng trắng và dấu phẩy/chấm phẩy cuối (câu gõ tắt hay kết thúc bằng dấu phẩy) */
export const gonCau = (text: string) => text.trim().replace(/[,;\s]+$/u, "");

/** Câu "bình thường": theo quy ước mã của bác sĩ kết thúc bằng "bt" (tbt, mbt, hbt…), ô khám, không giống đơn thuốc */
export function laCauBinhThuong(g: GoTat): boolean {
  return /bt\d?$/iu.test(g.ma) && ["kham_toan_than", "kham_khac", "kham_chuyen_khoa"].includes(g.o) && !GIONG_DON_THUOC.test(g.noi_dung) && gonCau(g.noi_dung) !== "";
}

const BO_PHAN: [RegExp, DuongDanDoan][] = [
  [/^tai\b/iu, "/phieu_kham/kham_chuyen_khoa/tai"],
  [/^mũi\b/iu, "/phieu_kham/kham_chuyen_khoa/mui"],
  [/^vòm\b/iu, "/phieu_kham/kham_chuyen_khoa/vom"],
  [/^họng\b/iu, "/phieu_kham/kham_chuyen_khoa/hong"],
];

/** Câu bình thường theo từng đường dẫn; câu khám chuyên khoa chỉ nhận khi mở đầu bằng tên bộ phận (Tai:/Mũi:/Họng:/Vòm:) */
export function cauBinhThuongTheoDuongDan(vanMau: GoTat[]): Partial<Record<DuongDanDoan, string[]>> {
  const ket: Partial<Record<DuongDanDoan, string[]>> = {};
  for (const g of vanMau) {
    if (!laCauBinhThuong(g)) continue;
    const cau = gonCau(g.noi_dung);
    const duongDan: DuongDanDoan | undefined = g.o === "kham_toan_than" ? "/phieu_kham/kham_toan_than"
      : g.o === "kham_khac" ? "/phieu_kham/kham_khac"
      : BO_PHAN.find(([mau]) => mau.test(cau))?.[1];
    if (!duongDan) continue;
    // Câu gộp "Mũi: ... Vòm: ..." tách làm hai: phần mũi cho ô mũi, phần vòm cho ô vòm, để ô không lẫn nhau
    const tachVom = duongDan === "/phieu_kham/kham_chuyen_khoa/mui" ? /^([\s\S]*?)[.,;\s]*\b(Vòm\s*:[\s\S]*)$/iu.exec(cau) : null;
    if (tachVom && tachVom[1].trim()) {
      (ket[duongDan] ??= []).push(tachVom[1].trim());
      (ket["/phieu_kham/kham_chuyen_khoa/vom"] ??= []).push(gonCau(tachVom[2]));
    } else (ket[duongDan] ??= []).push(cau);
  }
  return ket;
}

const TU_KHOA_BO_PHAN: [RegExp, DuongDanDoan][] = [
  [/(?<![\p{L}])(?:họng|ami[dđ]an|amydan|amygdal|thanh quản|dây thanh|hạ họng|thanh môn|lưỡi gà|khẩu cái)(?![\p{L}])/iu, "/phieu_kham/kham_chuyen_khoa/hong"],
  [/(?<![\p{L}])(?:tai|ống tai|màng nhĩ|nhĩ|vành tai|xương chũm)(?![\p{L}])/iu, "/phieu_kham/kham_chuyen_khoa/tai"],
  [/(?<![\p{L}])(?:mũi|cuốn|vách ngăn|khe mũi|khe giữa|khe trên|xoang|polyp|polip|hốc mũi)(?![\p{L}])/iu, "/phieu_kham/kham_chuyen_khoa/mui"],
  [/(?<![\p{L}])(?:vòm|v\.?a|adenoid)(?![\p{L}])/iu, "/phieu_kham/kham_chuyen_khoa/vom"],
];

// Dấu hiệu toàn thân: có lời nói nhắc tới thì không được đoán "không sốt, tỉnh táo" cho ô khám toàn thân. "phù nề" là tại chỗ nên không tính.
const DAU_HIEU_TOAN_THAN = /(?<![\p{L}])(?:sốt|nhiệt độ|mạch|huyết áp|nhịp thở|spo2|bão hòa|li bì|lơ mơ|lừ đừ|mệt|hôn mê|co giật|vật vã|tím|hạch|phù(?!\s*nề)|khó thở|xanh xao|mất nước|sụt cân|suy kiệt)(?![\p{L}])|\d\s*(?:độ(?:\s*c)?|°\s*c?)(?![\p{L}])|(?<![\p{L}])(?:ha|hr)\s*\d/iu;
// Bộ phận ngoài tai mũi họng mà câu mẫu của ô kham_khac tả (phổi, tim, bụng...)
const DAU_HIEU_KHAM_KHAC = /(?<![\p{L}])(?:phổi|phế|ran|rì rào|tim|nhịp tim|tiếng tim|ngực|bụng|gan|lách|tứ chi|cột sống|khớp|tuyến giáp|thần kinh|da)(?![\p{L}])/iu;

/** Bộ phận ô khám mà lời nói có nhắc tới (bất kỳ ai nói). Bỏ cụm "tai mũi họng" (tên chuyên khoa/dịch vụ) để không chặn cả ba. */
export function boPhanDuocNhac(text: string): Set<DuongDanDoan> {
  const sach = text.normalize("NFC").replace(/tai[\s,-]*mũi[\s,-]*họng/giu, " ");
  return new Set(TU_KHOA_BO_PHAN.filter(([mau]) => mau.test(sach)).map(([, duongDan]) => duongDan));
}

/** Mọi đường dẫn "doan" bị chặn vì lời nói đã nhắc tới: bộ phận chuyên khoa, dấu hiệu toàn thân, bộ phận của ô kham_khac */
export function duongDanDoanBiChan(text: string): Set<DuongDanDoan> {
  const chan = boPhanDuocNhac(text);
  const nfc = text.normalize("NFC");
  if (DAU_HIEU_TOAN_THAN.test(nfc)) chan.add("/phieu_kham/kham_toan_than");
  if (DAU_HIEU_KHAM_KHAC.test(nfc)) chan.add("/phieu_kham/kham_khac");
  return chan;
}

/** Câu bình thường theo ô của phiếu một dòng (luồng LLM cũ); mỗi ô một danh sách các dòng hợp lệ */
export function cauBinhThuongTheoO(vanMau: GoTat[]): Partial<Record<(typeof O_DOAN_PHIEU)[number], string[]>> {
  const ket: Partial<Record<(typeof O_DOAN_PHIEU)[number], string[]>> = {};
  for (const g of vanMau) {
    if (!laCauBinhThuong(g) || (g.o !== "kham_toan_than" && g.o !== "kham_chuyen_khoa")) continue;
    (ket[g.o] ??= []).push(gonCau(g.noi_dung));
  }
  return ket;
}
