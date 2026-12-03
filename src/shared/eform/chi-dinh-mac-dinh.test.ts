import assert from "node:assert/strict";
import { test } from "node:test";
import { MA_CHI_DINH_MAC_DINH, chiDinhMacDinh, themChiDinhMacDinh } from "./chi-dinh-mac-dinh";
import type { DongChiDinh } from "./dien-phieu";

const dichVu = [
  { ma: MA_CHI_DINH_MAC_DINH, ten: "Khám Tai Mũi Họng" },
  { ma: "20.13", ten: "Nội soi tai mũi họng" },
];
const dongKhac: DongChiDinh = { ma: "20.13", ten: "Nội soi tai mũi họng", so_luong: "1", ghi_chu: "", nguon: "ai", ung_vien: [] };

test("dòng mặc định lấy tên từ danh mục và coi như bác sĩ nhập", () => {
  const dong = chiDinhMacDinh(dichVu);
  assert.equal(dong?.ma, MA_CHI_DINH_MAC_DINH);
  assert.equal(dong?.ten, "Khám Tai Mũi Họng");
  assert.equal(dong?.nguon, "bs");
});

test("danh mục không có mã thì không thêm", () => {
  assert.equal(chiDinhMacDinh([dichVu[1]]), null);
  const rows = [dongKhac];
  assert.equal(themChiDinhMacDinh(rows, [dichVu[1]]), rows);
});

test("không thêm trùng và giữ các dòng có sẵn", () => {
  const them = themChiDinhMacDinh([dongKhac], dichVu);
  assert.deepEqual(them.map((row) => row.ma), [MA_CHI_DINH_MAC_DINH, "20.13"]);
  assert.equal(themChiDinhMacDinh(them, dichVu), them);
});
