import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { goNhanhThuoc, tachCachDung } from "./go-nhanh-thuoc";
import type { CatalogItem, VietTat } from "../types";
import type { DonDaKe } from "./thoi-quen";

const thuoc = JSON.parse(fs.readFileSync("data/catalog/thuoc.json", "utf8")) as CatalogItem[];
const vietTat = JSON.parse(fs.readFileSync("config/viet-tat.json", "utf8")) as VietTat;

test("tách cách dùng: liều, lần, thời điểm, ngày", () => {
  const r = tachCachDung("para 1v x3 sau ăn 5n");
  assert.deepEqual(r.cach, { so_ngay: "5", so_lan_ngay: "3", lieu_moi_lan: "1 viên", thoi_diem: "Sau ăn" });
  assert.equal(r.con, "para");
});

test("nhiều kiểu gõ", () => {
  assert.equal(tachCachDung("a 2 nhát 3 lần 7 ngày").cach.lieu_moi_lan, "2 nhát");
  assert.equal(tachCachDung("a 5ml 3l").cach.so_lan_ngay, "3");
  assert.equal(tachCachDung("a 5ml").cach.lieu_moi_lan, "5 ml");
  assert.equal(tachCachDung("a 1 viên khi cần").cach.khi_can, true);
  assert.equal(tachCachDung("a kc").cach.khi_can, true);
  assert.equal(tachCachDung("a sáng tối").cach.thoi_diem, "Sáng, tối");
  assert.equal(tachCachDung("a sáng tối sau ăn").cach.thoi_diem, "Sáng, tối sau ăn");
  assert.equal(tachCachDung("a sáng").cach.thoi_diem, "Buổi sáng");
  assert.equal(tachCachDung("a trước ăn").cach.thoi_diem, "Trước ăn");
  assert.equal(tachCachDung("a 1/2v").cach.lieu_moi_lan, "1/2 viên");
});

test("khớp thuốc bằng danh mục, không thêm dòng khi không khớp", () => {
  const ok = goNhanhThuoc("amoxicillin 500 1v x3 sau ăn 5n", thuoc, vietTat, []);
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.dong.ma, "TH-003");
    assert.equal(ok.dong.nguon, "bs");
    assert.equal(ok.dong.so_ngay, "5");
  }
  const sai = goNhanhThuoc("zzzzqq 1v x3", thuoc, vietTat, []);
  assert.equal(sai.ok, false);
});

test("cùng tên khác hàm lượng, không gõ hàm lượng thì để bác sĩ chọn", () => {
  const r = goNhanhThuoc("augmentin 1v x2 7n", thuoc, vietTat, []);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.dong.nguon, "xem");
    assert.equal(r.dong.ma, "");
    assert.ok(r.dong.ung_vien.length >= 2);
    assert.equal(r.dong.so_ngay, "7");
  }
});

test("phần thiếu lấp theo lần trước, phần gõ luôn thắng", () => {
  const lichSu: DonDaKe[] = [{ id: "1", thoi_diem: "2026-11-01T08:00", icd_chinh: "J03", chi_dinh: [], loi_dan: "", don_thuoc: [
    { ma: "TH-003", ten: "Amoxicillin", ham_luong: "500 mg", duong_dung: "Uống", lieu_moi_lan: "2 viên", khi_can: false, so_lan_ngay: "2", thoi_diem: "Sau ăn", so_ngay: "7", so_luong_ke: "", ghi_chu: "" },
  ] }];
  const r = goNhanhThuoc("amoxicillin 500 x3", thuoc, vietTat, lichSu);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.dong.so_lan_ngay, "3");
    assert.equal(r.dong.lieu_moi_lan, "2 viên");
    assert.equal(r.dong.so_ngay, "7");
    assert.equal(r.dong.duong_dung, "Uống");
    assert.equal(r.nguonCachDung, "lan_truoc");
  }
});

test("para: gõ hàm lượng thì chọn đúng, không gõ thì chờ bác sĩ chọn", () => {
  const dung = goNhanhThuoc("para 500 1v x3 sau ăn 5n", thuoc, vietTat, []);
  assert.ok(dung.ok && dung.dong.ma === "TH-013" && dung.dong.nguon === "bs");
  const moHo = goNhanhThuoc("paracetamol kc", thuoc, vietTat, []);
  assert.ok(moHo.ok);
  if (moHo.ok) { assert.equal(moHo.dong.nguon, "xem"); assert.equal(moHo.dong.khi_can, true); }
});

test("lọc tiếp theo đơn vị liều so với dạng bào chế", () => {
  const para = goNhanhThuoc("para 1v x3 sau ăn 5n", thuoc, vietTat, []);
  assert.ok(para.ok);
  if (para.ok) { assert.equal(para.dong.ma, "TH-013"); assert.equal(para.dong.nguon, "bs"); assert.equal(para.dong.duong_dung, "Uống"); }
  const amox = goNhanhThuoc("amox 1 gói x2 5n", thuoc, vietTat, []);
  assert.ok(amox.ok && amox.dong.ma === "TH-004");
  const aug = goNhanhThuoc("augmentin 1v x2 7n", thuoc, vietTat, []);
  assert.ok(aug.ok && aug.dong.nguon === "xem" && aug.dong.ung_vien.length === 2);
});
