import { approvalState, requiredApprovalScopes, DON_THUOC_TRONG, type ApprovalScope } from "@/shared/clinical/approvals";
import type { Encounter } from "@/shared/clinical/types";
import type { WarningRules } from "@/shared/types";
import { bungDonViLieu, computeTotal } from "@/shared/validate";
import type { DongThuoc } from "./dien-phieu";

function moTaSoLan(row: DongThuoc, rules: WarningRules): string {
  if (!row.lieu_moi_lan) return "";
  const lieu = bungDonViLieu(row.lieu_moi_lan, rules);
  if (!row.khi_can) return `${lieu} × ${row.so_lan_ngay} lần/ngày`;
  return row.so_lan_ngay ? `${lieu} khi cần, tối đa ${row.so_lan_ngay} lần/ngày` : `${lieu} khi cần`;
}

/** Một dòng mô tả cách dùng: hàm lượng, đường dùng, liều, thời điểm, số ngày, SL bác sĩ ghi, ghi chú */
export function moTaLieu(row: DongThuoc, rules: WarningRules): string {
  return [row.ham_luong, row.duong_dung, moTaSoLan(row, rules), row.thoi_diem, row.so_ngay && `${row.so_ngay} ngày`, row.so_luong_ke && `SL ${row.so_luong_ke}`, row.ghi_chu]
    .filter(Boolean)
    .join(" · ");
}

/** Tổng SL: số bác sĩ gõ nếu > 0, không thì tự tính; null khi chưa xác định */
export function tongSoLuong(row: DongThuoc, rules: WarningRules): number | null {
  return computeTotal({ lieu_moi_lan: row.lieu_moi_lan, so_lan_ngay: row.so_lan_ngay, so_ngay: row.so_ngay, so_luong_ke: row.so_luong_ke ?? "" }, rules);
}

/**
 * Chuẩn hoá nguồn dòng thuốc, bỏ cờ tu_ai. Mặc định "ai" thành "bs": gợi ý bác sĩ tự chọn (mẫu, thói quen) là của bác sĩ, chưa chắc giữ "xem".
 * `giuAi`: giữ "ai" cho dòng AI soạn từ lời bác sĩ (quy tắc 8) cho tới khi bác sĩ sửa hoặc xem; dùng khi lưu phiếu.
 * Khi lưu (giuAi) cũng giữ cờ tu_ai và thoi_quen để máy chủ ghi nguồn lên hồ sơ (AI / thói quen).
 */
export function chuanHoaNguonThuoc(rows: DongThuoc[], tuyChon: { giuAi?: boolean } = {}): DongThuoc[] {
  return rows.map((row) => {
    const moi: DongThuoc = { ...row, nguon: row.nguon === "ai" && !tuyChon.giuAi ? "bs" : row.nguon };
    if (!tuyChon.giuAi) { delete moi.tu_ai; delete moi.thoi_quen; }
    return moi;
  });
}

/** Dòng thuốc chưa duyệt mà bác sĩ còn phải chọn lại thuốc: chưa có mã, hoặc còn ứng viên khác để chọn */
export function canChonLaiThuoc(row: DongThuoc): boolean {
  return row.nguon === "xem" && (!row.ma || row.ung_vien.length > 0);
}

/** Nhãn nguồn của dòng thuốc; dòng AI soạn từ lời bác sĩ ghi rõ là của AI; null khi không cần nhãn */
export function nhanThuoc(row: DongThuoc): string | null {
  if (row.nguon === "ai") return "AI soạn, cần xem";
  if (row.nguon === "xem" && row.thoi_quen && !canChonLaiThuoc(row)) return "Tự điền theo thói quen, cần xem";
  if (row.nguon === "xem") return canChonLaiThuoc(row) ? "Cần chọn đúng thuốc" : "Chưa duyệt";
  if (row.nguon === "sua") return "Đã sửa";
  return null;
}

interface DieuKien { ok: boolean; lyDo: string }

/** Điều kiện bật nút In phiếu khám / In đơn thuốc, và có in lời dặn, hẹn tái khám trên đơn không */
export function dieuKienIn(record: Encounter, chuaLuu: boolean): { phieu: DieuKien; don: DieuKien } {
  // G1.8 (30/11): In không còn đợi bước Duyệt. Đã Lưu là in được; duyệt được ghi ngầm lúc bấm In (EformScreen)
  const phieu: DieuKien = chuaLuu ? { ok: false, lyDo: "Chưa lưu" } : { ok: true, lyDo: "" };

  const deCap = (record.don_thuoc ?? DON_THUOC_TRONG).de_cap;
  const don: DieuKien = chuaLuu
    ? { ok: false, lyDo: "Chưa lưu" }
    : deCap === "khong_ke_don"
      ? { ok: false, lyDo: "Không kê đơn thuốc" }
      : deCap !== "co_ke_don"
        ? { ok: false, lyDo: "Đơn chưa có thuốc" }
        : { ok: true, lyDo: "" };

  return { phieu, don };
}

/** Các phần của phiếu khám (không tính đơn thuốc) đều đã duyệt bản hiện tại: bản in ghi "Bản đã duyệt" */
export function phieuDaDuyetDu(record: Encounter): boolean {
  return requiredApprovalScopes(record).filter((scope) => scope !== "prescription").every((scope) => approvalState(record, scope) === "current");
}

/** Thời điểm duyệt mới nhất của một phần (chuỗi ISO); undefined khi chưa duyệt lần nào */
export function duyetMoiNhat(record: Encounter, scope: Encounter["approval_versions"][number]["scope"]): string | undefined {
  return record.approval_versions.findLast((item) => item.scope === scope)?.approved_at;
}

/** Thời điểm duyệt mới nhất trong các phần của phiếu khám (không tính đơn thuốc); undefined khi chưa phần nào được duyệt */
export function duyetPhieuMoiNhat(record: Encounter): string | undefined {
  return requiredApprovalScopes(record)
    .filter((scope) => scope !== "prescription")
    .map((scope) => duyetMoiNhat(record, scope))
    .filter((luc): luc is string => Boolean(luc))
    .sort()
    .at(-1);
}

const duong = (value: string | undefined) => Number(value) > 0;

/**
 * Lỗi của đơn thuốc trước khi in, mô phỏng validatePrescription của server (approval-service).
 * Trả các câu ngắn; lỗi cùng một thuốc gộp thành một câu "Tên thuốc: lỗi 1, lỗi 2".
 */
export function loiDonThuoc(rows: DongThuoc[], rules: WarningRules, coIcd: boolean): string[] {
  const out: string[] = [];
  if (!coIcd) out.push("Chưa có chẩn đoán có mã ICD");
  for (const row of rows) {
    const loi: string[] = [];
    if (!row.ma?.trim()) loi.push("chưa chọn đúng thuốc trong danh mục");
    if (!row.lieu_moi_lan?.trim()) loi.push("thiếu liều mỗi lần");
    if (!row.khi_can) {
      if (!duong(row.so_lan_ngay)) loi.push("thiếu số lần mỗi ngày");
      if (!duong(row.so_ngay)) loi.push("thiếu số ngày");
    }
    if (loi.length === 0 && tongSoLuong(row, rules) === null) loi.push("không xác định được Tổng SL, hãy nhập số lượng kê");
    if (loi.length > 0) out.push(`${row.ten?.trim() || "Thuốc chưa có tên"}: ${loi.join(", ")}`);
  }
  return out;
}

/**
 * Các phần cần ghi nhận duyệt ngầm theo việc đang làm (bấm In hoặc Hoàn tất khám):
 * phiếu khám = mọi phần bắt buộc chưa duyệt bản hiện tại trừ đơn thuốc; đơn thuốc = chỉ đơn thuốc; hoàn tất = tất cả.
 */
export function phanDuyetKhiIn(record: Encounter, viec: "phieu-kham" | "don-thuoc" | "hoan-tat"): ApprovalScope[] {
  const chua = requiredApprovalScopes(record).filter((scope) => approvalState(record, scope) !== "current");
  if (viec === "hoan-tat") return chua;
  return chua.filter((scope) => (viec === "don-thuoc") === (scope === "prescription"));
}
