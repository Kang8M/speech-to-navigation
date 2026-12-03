// Số ngày chung cả đơn: ô ở đầu bảng thuốc điền `so_ngay` cho các dòng còn trống.
// Chỉ là ô tiện nhập trên màn hình, không lưu vào hồ sơ; mỗi dòng vẫn có `so_ngay` riêng.
import type { DongThuoc } from "./dien-phieu";

/** Chỉ nhận số nguyên dương ("5"); chữ khác coi như chưa nhập */
export const laSoNgayHopLe = (value: string) => /^[1-9]\d{0,2}$/.test(value.trim());

/**
 * Điền số ngày chung cho các dòng đang trống. Dòng có số ngày khác thì giữ nguyên.
 * Đổi số chung từ `cu` sang `moi`: dòng đang đúng bằng số chung cũ (nhiều khả năng do ô này điền) đi theo số mới.
 */
export function apSoNgayChung(rows: DongThuoc[], moi: string, cu = ""): DongThuoc[] {
  if (!laSoNgayHopLe(moi)) return rows;
  const so = moi.trim();
  const soCu = laSoNgayHopLe(cu) ? cu.trim() : null;
  let doi = false;
  const ketQua = rows.map((row) => {
    const hienTai = row.so_ngay.trim();
    if ((hienTai === "" || hienTai === soCu) && hienTai !== so) { doi = true; return { ...row, so_ngay: so }; }
    return row;
  });
  return doi ? ketQua : rows;
}
