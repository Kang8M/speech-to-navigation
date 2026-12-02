import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { requiredApprovalScopes } from "@/shared/clinical/approvals";
import type { Encounter, JsonValue } from "@/shared/clinical/types";
import type { WarningRules } from "@/shared/types";
import type { DongThuoc } from "./dien-phieu";
import { canChonLaiThuoc, chuanHoaNguonThuoc, dieuKienIn, duyetMoiNhat, duyetPhieuMoiNhat, loiDonThuoc, moTaLieu, nhanThuoc, phanDuyetKhiIn, phieuDaDuyetDu, tongSoLuong } from "./don-thuoc";

const rules = JSON.parse(fs.readFileSync("config/canh-bao.json", "utf8")) as WarningRules;
const dong = (patch: Partial<DongThuoc> = {}): DongThuoc => ({ ma: "T1", ten: "Paracetamol", ham_luong: "500mg", duong_dung: "uống", lieu_moi_lan: "1 viên", khi_can: false, so_lan_ngay: "3", thoi_diem: "sau ăn", so_ngay: "5", so_luong_ke: "", ghi_chu: "", nguon: "bs", ung_vien: [], ...patch });

test("moTaLieu: thuốc thường, khi cần và SL", () => {
  assert.equal(moTaLieu(dong(), rules), "500mg · uống · 1 viên × 3 lần/ngày · sau ăn · 5 ngày");
  assert.equal(moTaLieu(dong({ khi_can: true, so_lan_ngay: "", thoi_diem: "", so_ngay: "", so_luong_ke: "6" }), rules), "500mg · uống · 1 viên khi cần · SL 6");
  assert.match(moTaLieu(dong({ khi_can: true, so_lan_ngay: "4" }), rules), /1 viên khi cần, tối đa 4 lần\/ngày/);
});

test("tongSoLuong: tự tính, SL bác sĩ gõ thắng, khi cần không số lượng là null", () => {
  assert.equal(tongSoLuong(dong(), rules), 15);
  assert.equal(tongSoLuong(dong({ so_luong_ke: "10" }), rules), 10);
  assert.equal(tongSoLuong(dong({ khi_can: true, so_lan_ngay: "", so_ngay: "" }), rules), null);
});

test("chuanHoaNguonThuoc: giuAi giữ dòng AI soạn (quy tắc 8) và cờ tu_ai/thoi_quen để máy chủ ghi nguồn", () => {
  const out = chuanHoaNguonThuoc([dong({ nguon: "ai", tu_ai: true }), dong({ nguon: "xem" })], { giuAi: true });
  assert.deepEqual(out.map((r) => r.nguon), ["ai", "xem"]);
  assert.equal(out[0].tu_ai, true);
  assert.ok(chuanHoaNguonThuoc([dong({ nguon: "xem", thoi_quen: true })], { giuAi: true })[0].thoi_quen);
  assert.ok(chuanHoaNguonThuoc([dong({ nguon: "xem", thoi_quen: true })]).every((r) => !("thoi_quen" in r)));
});

test("chuanHoaNguonThuoc: mặc định ai thành bs (gợi ý bác sĩ tự chọn), xem và sua giữ, bỏ tu_ai", () => {
  const out = chuanHoaNguonThuoc([dong({ nguon: "ai", tu_ai: true }), dong({ nguon: "xem" }), dong({ nguon: "sua" })]);
  assert.deepEqual(out.map((r) => r.nguon), ["bs", "xem", "sua"]);
  assert.ok(out.every((r) => !("tu_ai" in r)));
});

const base = (): Encounter => ({ ...JSON.parse(fs.readFileSync("docs/task-2/examples/encounter-service.example.json", "utf8")), tom_tat: null });
function approve(record: Encounter, scope: string) {
  record.approval_versions.push({ id: `a-${record.approval_versions.length}`, scope: scope as never, snapshot: structuredClone(record) as unknown as JsonValue, digest: "d", approved_by: "bs", approved_at: "2026-11-14T00:00:00Z", sources: [] });
}
function themThuoc(record: Encounter, deCap: "co_ke_don" | "khong_ke_don" | "chua_de_cap" = "co_ke_don") {
  const mau = record.chi_dinh.items[0];
  record.don_thuoc = { de_cap: deCap, items: deCap === "co_ke_don" ? [{ id: "rx-1", noi_dung: { ten_thuoc: "Paracetamol", ham_luong: "500mg", duong_dung: "uống", lieu_moi_lan: "1 viên", khi_can: false, so_lan_ngay: "3", thoi_diem: null, so_ngay: "5", so_luong_ke: null, ghi_chu: null }, danh_muc: structuredClone(mau.danh_muc), chan_doan_ids: [], requester_id: null, requested_at: null, review: structuredClone(mau.review) }] : [] };
}
const duyetHet = (record: Encounter, tru: string[] = []) => {
  for (const scope of requiredApprovalScopes(record)) if (!tru.includes(scope)) approve(record, scope);
};

test("dieuKienIn: chưa lưu tắt cả hai nút", () => {
  const record = base(); themThuoc(record); duyetHet(record);
  const kq = dieuKienIn(record, true);
  assert.deepEqual([kq.phieu.ok, kq.phieu.lyDo, kq.don.ok, kq.don.lyDo], [false, "Chưa lưu", false, "Chưa lưu"]);
});

test("dieuKienIn: đã lưu thì in được phiếu và đơn dù chưa duyệt phần nào", () => {
  const record = base(); themThuoc(record);
  const kq = dieuKienIn(record, false);
  assert.deepEqual([kq.phieu.ok, kq.don.ok], [true, true]);
  assert.equal(phieuDaDuyetDu(record), false);
  duyetHet(record, ["prescription"]);
  assert.equal(phieuDaDuyetDu(record), true);
});

test("dieuKienIn: chưa có thuốc và không kê đơn thì tắt nút đơn", () => {
  const chua = base(); themThuoc(chua, "chua_de_cap");
  assert.deepEqual([dieuKienIn(chua, false).don.ok, dieuKienIn(chua, false).don.lyDo], [false, "Đơn chưa có thuốc"]);
  const khong = base(); themThuoc(khong, "khong_ke_don"); duyetHet(khong);
  assert.equal(dieuKienIn(khong, false).don.ok, false);
  assert.equal(dieuKienIn(khong, false).don.lyDo, "Không kê đơn thuốc");
});

test("duyetMoiNhat: lấy lần duyệt mới nhất đúng phần, không có thì undefined", () => {
  const record = base();
  assert.equal(duyetMoiNhat(record, "prescription"), undefined);
  approve(record, "prescription");
  approve(record, "conclusion");
  record.approval_versions.push({ ...structuredClone(record.approval_versions[0]), id: "a-moi", approved_at: "2026-11-20T01:00:00Z" });
  assert.equal(duyetMoiNhat(record, "prescription"), "2026-11-20T01:00:00Z");
  assert.equal(duyetMoiNhat(record, "conclusion"), "2026-11-14T00:00:00Z");
});

test("duyetPhieuMoiNhat: bỏ qua lần duyệt đơn thuốc, lấy mới nhất của các phần còn lại", () => {
  const record = base();
  themThuoc(record);
  assert.equal(duyetPhieuMoiNhat(record), undefined);
  duyetHet(record);
  const phieu = requiredApprovalScopes(record).filter((scope) => scope !== "prescription");
  record.approval_versions.find((item) => item.scope === "prescription")!.approved_at = "2026-12-01T00:00:00Z";
  assert.equal(duyetPhieuMoiNhat(record), "2026-11-14T00:00:00Z");
  record.approval_versions.find((item) => item.scope === phieu[0])!.approved_at = "2026-11-15T00:00:00Z";
  assert.equal(duyetPhieuMoiNhat(record), "2026-11-15T00:00:00Z");
});

test("moTaLieu: bung đơn vị gõ tắt của liều khi in", () => {
  assert.equal(moTaLieu(dong({ lieu_moi_lan: "1 v" }), rules), "500mg · uống · 1 viên × 3 lần/ngày · sau ăn · 5 ngày");
  assert.match(moTaLieu(dong({ lieu_moi_lan: "1/2v", khi_can: true, so_lan_ngay: "" }), rules), /1\/2 viên khi cần/);
});

test("canChonLaiThuoc: chỉ dòng chưa duyệt thiếu mã hoặc còn ứng viên mới cần chọn lại", () => {
  const uv = [{ ma: "T2", ten: "Khác" }] as DongThuoc["ung_vien"];
  assert.equal(canChonLaiThuoc(dong({ nguon: "xem" })), false);
  assert.equal(canChonLaiThuoc(dong({ nguon: "xem", ma: "" })), true);
  assert.equal(canChonLaiThuoc(dong({ nguon: "xem", ung_vien: uv })), true);
  assert.equal(canChonLaiThuoc(dong({ nguon: "bs", ma: "" })), false);
});

test("nhanThuoc: nhãn riêng cho dòng thuốc, dòng AI soạn ghi rõ", () => {
  assert.equal(nhanThuoc(dong({ nguon: "ai" })), "AI soạn, cần xem");
  assert.equal(nhanThuoc(dong({ nguon: "xem" })), "Chưa duyệt");
  assert.equal(nhanThuoc(dong({ nguon: "xem", ma: "" })), "Cần chọn đúng thuốc");
  assert.equal(nhanThuoc(dong({ nguon: "sua" })), "Đã sửa");
  assert.equal(nhanThuoc(dong({ nguon: "bs" })), null);
});

test("loiDonThuoc: đơn đủ thì không lỗi; thiếu ICD, danh mục, liều, số lần, số ngày, Tổng SL", () => {
  assert.deepEqual(loiDonThuoc([dong()], rules, true), []);
  assert.deepEqual(loiDonThuoc([dong()], rules, false), ["Chưa có chẩn đoán có mã ICD"]);
  assert.deepEqual(loiDonThuoc([dong({ ma: "" })], rules, true), ["Paracetamol: chưa chọn đúng thuốc trong danh mục"]);
  assert.deepEqual(loiDonThuoc([dong({ lieu_moi_lan: "" })], rules, true), ["Paracetamol: thiếu liều mỗi lần"]);
  assert.deepEqual(loiDonThuoc([dong({ so_lan_ngay: "", so_ngay: "0" })], rules, true), ["Paracetamol: thiếu số lần mỗi ngày, thiếu số ngày"]);
  assert.deepEqual(loiDonThuoc([dong({ khi_can: true, so_lan_ngay: "", so_ngay: "" })], rules, true), ["Paracetamol: không xác định được Tổng SL, hãy nhập số lượng kê"]);
  assert.deepEqual(loiDonThuoc([dong({ khi_can: true, so_lan_ngay: "", so_ngay: "", so_luong_ke: "6" })], rules, true), []);
});

test("phanDuyetKhiIn: phiếu khám trừ đơn thuốc, đơn thuốc chỉ prescription, hoàn tất là tất cả; phần đã duyệt bị bỏ", () => {
  const record = base();
  themThuoc(record);
  const tatCa = requiredApprovalScopes(record);
  assert.ok(tatCa.includes("prescription"));
  assert.deepEqual(phanDuyetKhiIn(record, "phieu-kham"), tatCa.filter((s) => s !== "prescription"));
  assert.deepEqual(phanDuyetKhiIn(record, "don-thuoc"), ["prescription"]);
  assert.deepEqual(phanDuyetKhiIn(record, "hoan-tat"), tatCa);
  duyetHet(record, ["initial_note"]);
  assert.deepEqual(phanDuyetKhiIn(record, "phieu-kham"), ["initial_note"]);
  assert.deepEqual(phanDuyetKhiIn(record, "don-thuoc"), []);
  assert.deepEqual(phanDuyetKhiIn(record, "hoan-tat"), ["initial_note"]);
});

test("nhanThuoc: dòng thói quen còn nguồn xem có nhãn riêng", () => {
  assert.equal(nhanThuoc(dong({ nguon: "xem", thoi_quen: true, ma: "TH-1", ung_vien: [] })), "Tự điền theo thói quen, cần xem");
});
