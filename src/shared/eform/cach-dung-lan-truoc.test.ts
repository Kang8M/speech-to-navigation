import assert from "node:assert/strict";
import { test } from "node:test";
import { cachDungLanTruoc, dienCachDung, duongDungTheoDangBaoChe } from "./cach-dung-lan-truoc";
import type { DonDaKe } from "./thoi-quen";

const thuoc = (ma: string, lieu: string, soNgay: string) => ({
  ma, ten: "Para", ham_luong: "500 mg", duong_dung: "Uống", lieu_moi_lan: lieu, khi_can: true, so_lan_ngay: "3", thoi_diem: "sau ăn", so_ngay: soNgay, so_luong_ke: "99", ghi_chu: "ghi chú cũ",
});
const don = (id: string, thoiDiem: string, ma: string, lieu: string, soNgay: string): DonDaKe => ({ id, thoi_diem: thoiDiem, icd_chinh: "J03", chi_dinh: [], don_thuoc: [thuoc(ma, lieu, soNgay)], loi_dan: "" });
const lichSu = [don("a", "2026-11-01T08:00", "TH-1", "1 viên", "3"), don("b", "2026-11-20T08:00", "TH-1", "2 viên", "5")];

test("lấy lần gần nhất, không chép số lượng và ghi chú", () => {
  const c = cachDungLanTruoc("TH-1", lichSu);
  assert.equal(c?.lieu_moi_lan, "2 viên");
  assert.equal(c?.so_ngay, "5");
  assert.equal(c?.khi_can, true);
  assert.ok(!("so_luong_ke" in (c ?? {})) && !("ghi_chu" in (c ?? {})));
  assert.equal(cachDungLanTruoc("TH-2", lichSu), null);
});

test("chưa từng kê thì chỉ suy đường dùng từ dạng bào chế", () => {
  const r = dienCachDung({ ma: "TH-9", ten: "X", dang_bao_che: "Dung dịch nhỏ tai" }, lichSu);
  assert.deepEqual(r, { patch: { duong_dung: "Nhỏ tai" }, nguon: "dang_bao_che" });
  assert.deepEqual(dienCachDung({ ma: "TH-9", ten: "X", dang_bao_che: "Khác" }, lichSu), { patch: {}, nguon: null });
});

test("không đè ô đã có chữ", () => {
  const r = dienCachDung({ ma: "TH-1", ten: "Para" }, lichSu, { so_ngay: "7" });
  assert.equal(r.nguon, "lan_truoc");
  assert.ok(!("so_ngay" in r.patch));
  assert.equal(r.patch.lieu_moi_lan, "2 viên");
});

test("đường dùng theo dạng bào chế", () => {
  assert.equal(duongDungTheoDangBaoChe("Viên nén"), "Uống");
  assert.equal(duongDungTheoDangBaoChe("Gói bột pha dung dịch"), "Uống");
  assert.equal(duongDungTheoDangBaoChe("Siro"), "Uống");
  assert.equal(duongDungTheoDangBaoChe("Hỗn dịch xịt mũi"), "Xịt mũi");
  assert.equal(duongDungTheoDangBaoChe("Dung dịch nhỏ mũi"), "Nhỏ mũi");
});
