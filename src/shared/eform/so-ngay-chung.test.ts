import assert from "node:assert/strict";
import { test } from "node:test";
import type { DongThuoc } from "./dien-phieu";
import { apSoNgayChung, laSoNgayHopLe } from "./so-ngay-chung";

const dong = (so_ngay: string, khi_can = false): DongThuoc => ({ ma: "TH-1", ten: "A", ham_luong: "", duong_dung: "", lieu_moi_lan: "", khi_can, so_lan_ngay: "", thoi_diem: "", so_ngay, ghi_chu: "", nguon: "bs", ung_vien: [] });

test("điền dòng trống (kể cả khi cần), không đè dòng đã nhập số ngày khác", () => {
  const r = apSoNgayChung([dong(""), dong("3"), dong("", true)], "5");
  assert.deepEqual(r.map((x) => x.so_ngay), ["5", "3", "5"]);
});

test("đổi số chung thì dòng đang bằng số chung cũ đi theo, dòng khác giữ", () => {
  const r = apSoNgayChung([dong("5"), dong("3"), dong("")], "7", "5");
  assert.deepEqual(r.map((x) => x.so_ngay), ["7", "3", "7"]);
});

test("số không hợp lệ hoặc không có gì đổi thì trả lại đúng mảng cũ", () => {
  const rows = [dong("5")];
  assert.equal(apSoNgayChung(rows, "abc"), rows);
  assert.equal(apSoNgayChung(rows, "0"), rows);
  assert.equal(apSoNgayChung(rows, "5"), rows);
  assert.ok(laSoNgayHopLe(" 10 "));
});
