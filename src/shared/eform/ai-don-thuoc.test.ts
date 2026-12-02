import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import type { CatalogItem, VietTat } from "../types";
import { demThoiQuenChuaXem, demThuocAiChuaXem, soanDongThuocTuAi, tuDienThoiQuen } from "./ai-don-thuoc";
import type { DongChiDinh, DongThuoc } from "./dien-phieu";
import type { DonDaKe } from "./thoi-quen";

const thuoc = JSON.parse(fs.readFileSync("data/catalog/thuoc.json", "utf8")) as CatalogItem[];
const dichVu = JSON.parse(fs.readFileSync("data/catalog/dich-vu.json", "utf8")) as CatalogItem[];
const vietTat = JSON.parse(fs.readFileSync("config/viet-tat.json", "utf8")) as VietTat;

test("AI soạn đơn: thuốc khớp rõ có mã từ danh mục, nguồn ai, cách dùng theo lời bác sĩ", () => {
  const { them } = soanDongThuocTuAi([{ ten_thuoc: "para 500", cach_dung: "1 viên 3 lần sau ăn 5 ngày" }], thuoc, vietTat, [], []);
  assert.equal(them.length, 1);
  assert.equal(them[0].ma, "TH-013");
  assert.equal(them[0].nguon, "ai");
  assert.equal(them[0].tu_ai, true);
  assert.deepEqual([them[0].lieu_moi_lan, them[0].so_lan_ngay, them[0].so_ngay, them[0].thoi_diem], ["1 viên", "3", "5", "Sau ăn"]);
});

test("AI soạn đơn: nhiều ứng viên hoặc không khớp thì nguồn xem, không có mã; thuốc đã có trong đơn thì bỏ qua", () => {
  const mo = soanDongThuocTuAi([{ ten_thuoc: "amoxicillin", cach_dung: "1 viên 3 lần 5 ngày" }, { ten_thuoc: "zzzzqq", cach_dung: "2 lần" }], thuoc, vietTat, [], []);
  assert.deepEqual(mo.them.map((r) => r.nguon), ["xem", "xem"]);
  assert.ok(mo.them[0].ung_vien.length > 1 && mo.them[0].ma === "");
  assert.equal(mo.them[1].ma, "");
  assert.equal(mo.them[1].ten, "zzzzqq");
  const daCo = soanDongThuocTuAi([{ ten_thuoc: "para 500", cach_dung: "1 viên 3 lần" }], thuoc, vietTat, [], [{ ...mo.them[0], ma: "TH-013", ten: "Paracetamol" }]);
  assert.equal(daCo.them.length, 0);
  assert.equal(daCo.boQua, 1);
});

test("demThuocAiChuaXem: chỉ dòng AI đã có mã chưa xem", () => {
  const dong = (p: Partial<DongThuoc>): DongThuoc => ({ ma: "T1", ten: "x", ham_luong: "", duong_dung: "", lieu_moi_lan: "", so_lan_ngay: "", thoi_diem: "", so_ngay: "", ghi_chu: "", nguon: "bs", ung_vien: [], ...p });
  const rows = [dong({ nguon: "ai" }), dong({ nguon: "xem", tu_ai: true }), dong({ nguon: "xem" }), dong({ nguon: "sua" }), dong({ nguon: "ai", ma: "" })];
  assert.equal(demThuocAiChuaXem(rows).length, 2);
});

const lan = (id: string, thuocMa: string[], dv: string[]): DonDaKe => ({
  id, thoi_diem: `2026-11-0${id}T08:00:00Z`, icd_chinh: "J03.9", loi_dan: "",
  chi_dinh: dv.map((ma) => ({ ma, ten: dichVu.find((d) => d.ma === ma)!.ten, so_luong: "1", ghi_chu: "" })),
  don_thuoc: thuocMa.map((ma) => ({ ma, ten: thuoc.find((t) => t.ma === ma)!.ten, ham_luong: "500 mg", duong_dung: "uống", lieu_moi_lan: "1 viên", khi_can: false, so_lan_ngay: "3", thoi_diem: "Sau ăn", so_ngay: "5", so_luong_ke: "", ghi_chu: "" })),
});
const lichSu = [lan("1", ["TH-013", "TH-003"], ["DV-TMH-001"]), lan("2", ["TH-013"], ["DV-TMH-001"]), lan("3", ["TH-013"], [])];
const danhMuc = { dichVu, thuoc };

test("tự điền thói quen: ICD chính có lịch sử, tab trống thì điền dòng hay kê, nguồn xem, không điền dòng ít kê", () => {
  const kq = tuDienThoiQuen({ maIcdChinh: ["J03.9"], thoiQuen: lichSu, danhMuc, chiDinhHienTai: [], thuocHienTai: [] });
  assert.deepEqual(kq.thuocThem.map((r) => r.ma), ["TH-013"]);
  assert.deepEqual(kq.chiDinhThem.map((r) => r.ma), ["DV-TMH-001"]);
  assert.ok([...kq.thuocThem, ...kq.chiDinhThem].every((r) => r.nguon === "xem"));
});

test("tự điền thói quen: tab đã có dòng thì không điền; thuốc bác sĩ vừa nói thì không thêm bản thói quen trùng; ICD lạ thì không điền", () => {
  const chiDinhCo: DongChiDinh[] = [{ ma: "DV-TMH-001", ten: "Khám", so_luong: "1", ghi_chu: "", nguon: "bs", ung_vien: [] }];
  const coDong = tuDienThoiQuen({ maIcdChinh: ["J03.9"], thoiQuen: lichSu, danhMuc, chiDinhHienTai: chiDinhCo, thuocHienTai: [{ ...lichSu[0].don_thuoc[1], nguon: "bs", ung_vien: [] }] as DongThuoc[] });
  assert.equal(coDong.chiDinhThem.length, 0);
  assert.equal(coDong.thuocThem.length, 0);
  const noi = soanDongThuocTuAi([{ ten_thuoc: "para 500", cach_dung: "2 viên 2 lần" }], thuoc, vietTat, [], []).them;
  const kq = tuDienThoiQuen({ maIcdChinh: ["J03.9"], thoiQuen: lichSu, danhMuc, chiDinhHienTai: [], thuocHienTai: [], thuocMoiNoi: noi });
  assert.equal(kq.thuocThem.length, 0);
  assert.equal(tuDienThoiQuen({ maIcdChinh: ["Z99"], thoiQuen: lichSu, danhMuc, chiDinhHienTai: [], thuocHienTai: [] }).thuocThem.length, 0);
});

test("AI soạn đơn: không lấy liều/số ngày từ lần kê trước, phần bác sĩ không nói để trống", () => {
  const lanTruoc: DonDaKe[] = [{ id: "9", thoi_diem: "2026-11-09T08:00:00Z", icd_chinh: "J03.9", loi_dan: "", chi_dinh: [], don_thuoc: [{ ma: "TH-013", ten: "Paracetamol", ham_luong: "500 mg", duong_dung: "uống", lieu_moi_lan: "2 viên", khi_can: false, so_lan_ngay: "4", thoi_diem: "Sau ăn", so_ngay: "7", so_luong_ke: "", ghi_chu: "" }] }];
  const { them } = soanDongThuocTuAi([{ ten_thuoc: "para 500", cach_dung: null }], thuoc, vietTat, lanTruoc, []);
  assert.equal(them[0].ma, "TH-013");
  assert.deepEqual([them[0].lieu_moi_lan, them[0].so_lan_ngay, them[0].so_ngay, them[0].thoi_diem], ["", "", "", ""]);
});

test("tự điền thói quen: dòng mang cờ thoi_quen, đếm riêng để nhắc; sửa dòng (nguồn sua) thì hết nhắc", () => {
  const kq = tuDienThoiQuen({ maIcdChinh: ["J03.9"], thoiQuen: lichSu, danhMuc, chiDinhHienTai: [], thuocHienTai: [] });
  assert.ok([...kq.thuocThem, ...kq.chiDinhThem].every((r) => r.thoi_quen === true && r.tu_ai === false));
  assert.equal(demThoiQuenChuaXem([...kq.thuocThem, ...kq.chiDinhThem]).length, 2);
  assert.equal(demThoiQuenChuaXem(kq.thuocThem.map((r) => ({ ...r, nguon: "sua" as const }))).length, 0);
  assert.equal(demThuocAiChuaXem(kq.thuocThem).length, 0);
});
