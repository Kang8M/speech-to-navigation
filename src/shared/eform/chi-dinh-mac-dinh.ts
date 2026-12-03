// Chỉ định có sẵn ở mọi ca khám: dịch vụ "Khám Tai Mũi Họng" để chuyển sang thu phí.
// Đổi dịch vụ mặc định chỉ cần sửa MA_CHI_DINH_MAC_DINH (mã trong data/catalog/dich-vu.json).
import type { CatalogItem } from "../types";
import type { DongChiDinh } from "./dien-phieu";

export const MA_CHI_DINH_MAC_DINH = "DV-TMH-001";

/** Dòng chỉ định mặc định lấy theo mã từ danh mục; null khi danh mục không có mã này. Coi như bác sĩ nhập. */
export function chiDinhMacDinh(dichVu: CatalogItem[]): DongChiDinh | null {
  const item = dichVu.find((dv) => dv.ma === MA_CHI_DINH_MAC_DINH);
  return item ? { ma: item.ma, ten: item.ten, so_luong: "1", ghi_chu: "", nguon: "bs", ung_vien: [] } : null;
}

/** Thêm dòng mặc định vào đầu danh sách nếu chưa có dòng cùng mã. Trả lại chính mảng cũ khi không đổi. */
export function themChiDinhMacDinh(rows: DongChiDinh[], dichVu: CatalogItem[]): DongChiDinh[] {
  if (rows.some((row) => row.ma === MA_CHI_DINH_MAC_DINH)) return rows;
  const dong = chiDinhMacDinh(dichVu);
  return dong ? [dong, ...rows] : rows;
}
