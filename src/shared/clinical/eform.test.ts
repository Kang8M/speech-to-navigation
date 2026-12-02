import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import { emptyEncounter, parseEncounter } from "./schema";
import { applyEformSnapshot, projectEform, parseEformSnapshot } from "./eform";

const now = "2026-11-12T10:00:00+07:00";
const base = () => emptyEncounter({ id: "enc-test", patientId: "patient-demo", doctorId: "doctor-demo", now });
let sequence = 0;
const context = { now, newId: () => `row-${++sequence}`, services: [{ ma: "DV-1", ten: "Nội soi tai" }], drugs: [] as { ma: string; ten: string }[] };
test("maps explicit denials separately from unknowns and diagnosis stages separately", () => {
  const e = applyEformSnapshot(base(), parseEformSnapshot({ fields: {
    di_ung: { value: "Không xác định", nguon: "bs" },
    thuoc_dang_dung: { value: "NB không có", nguon: "bs" },
    mo_ta_ban_dau: { value: "Đau tai", nguon: "bs" },
    ly_do: { value: "Đau tai phải", nguon: "bs" },
  }, chiDinh: [], trangThai: "Đang khám" }), context);
  assert.equal(e.phieu_kham.di_ung.trang_thai, "khong_xac_dinh");
  assert.equal(e.phieu_kham.co_thuoc_dang_dung, false);
  assert.equal(e.phieu_kham.co_pttt, null);
  assert.equal(e.chan_doan.length, 1);
  assert.equal(e.chan_doan[0].noi_dung.giai_doan, "ban_dau");
  assert.equal(e.phieu_kham.ly_do_kham, "Đau tai phải");
  parseEncounter(e);
});
test("round trip preserves specialist regions, relative followup and service identifiers", () => {
  const e = JSON.parse(fs.readFileSync("docs/task-2/examples/encounter-service.example.json", "utf8"));
  const snapshot = projectEform(e);
  const restored = applyEformSnapshot(e, snapshot, context);
  assert.deepEqual(restored.phieu_kham.kham_chuyen_khoa, e.phieu_kham.kham_chuyen_khoa);
  assert.equal(restored.chi_dinh.items[0].id, e.chi_dinh.items[0].id);
  assert.equal(restored.chi_dinh.items[0].group_id, e.chi_dinh.items[0].group_id);
  const withFollowup = JSON.parse(fs.readFileSync("docs/task-2/examples/encounter.example.json", "utf8"));
  const same = applyEformSnapshot(withFollowup, projectEform(withFollowup), context);
  assert.deepEqual(same.phieu_kham.hen_tai_kham, withFollowup.phieu_kham.hen_tai_kham);
});
test("service quantity is nullable, code must be in hospital catalog, identifiers survive retry", () => {
  const snapshot = parseEformSnapshot({ fields: {}, trangThai: "Đang khám", chiDinh: [
    { ma: "DV-1", ten: "Nội soi tai", so_luong: "", ghi_chu: "Tai phải", nguon: "bs", ung_vien: [] },
  ] });
  const first = applyEformSnapshot(base(), snapshot, context);
  assert.equal(first.chi_dinh.items[0].noi_dung.so_luong, null);
  assert.equal(first.chi_dinh.items[0].danh_muc.code, "DV-1");
  const again = applyEformSnapshot(first, projectEform(first), context);
  assert.equal(again.chi_dinh.items[0].id, first.chi_dinh.items[0].id);
  snapshot.chiDinh[0].ma = "made-up";
  assert.throws(() => applyEformSnapshot(base(), snapshot, context), /danh mục/i);
  snapshot.chiDinh[0].ma = "";
  snapshot.chiDinh[0].so_luong = "hai";
  assert.throws(() => applyEformSnapshot(base(), snapshot, context), /số lượng/i);
});
test("snapshot cannot submit prescription, identity or approval; no date shifts with host timezone", () => {
  assert.throws(() => parseEformSnapshot({ fields: {}, chiDinh: [], trangThai: "Đang khám", donThuoc: [], donThuocKhac: [] }));
  assert.throws(() => parseEformSnapshot({ fields: { approved_by: { value: "doctor", nguon: "bs" } }, chiDinh: [], trangThai: "Đang khám" }));
  const e = applyEformSnapshot(base(), parseEformSnapshot({ fields: { thoi_gian_kham: { value: "2026-11-12T00:15", nguon: "bs" } }, chiDinh: [], trangThai: "Đang khám" }), context);
  assert.equal(e.encounter_at, "2026-11-12T00:15:00+07:00");
  assert.equal(projectEform(e).fields.thoi_gian_kham.value, "2026-11-12T00:15");
});

test("unchanged fields preserve AI provenance and accompanying diagnoses keep their stage", () => {
  const record = JSON.parse(fs.readFileSync("docs/task-2/examples/encounter.example.json", "utf8"));
  record.chan_doan[0].noi_dung.vai_tro = "kem_theo";
  record.chan_doan[0].icd.code = "J00";
  record.chan_doan[0].icd.display = "Mô tả cũ";
  const original = record.nguon_du_lieu.find((item: { field_path: string }) => item.field_path === "/phieu_kham/ly_do_kham");
  const saved = applyEformSnapshot(record, projectEform(record), context);
  assert.deepEqual(saved.nguon_du_lieu.find(item => item.field_path === "/phieu_kham/ly_do_kham"), original);
  assert.equal(saved.chan_doan[0].noi_dung.giai_doan, "ban_dau");
});

test("no-op save preserves original service wording, catalog snapshots and row evidence", () => {
  const record = JSON.parse(fs.readFileSync("docs/task-2/examples/encounter-service.example.json", "utf8"));
  const service = record.chi_dinh.items[0];
  service.noi_dung.ten_dich_vu = "Nội soi tai phải";
  service.danh_muc = { catalog_id: "hospital-service-id", code_system: "hospital-service", code: "DV-1", display: "Nội soi tai", catalog_version: "2026", trang_thai: "khop_mot", ung_vien_ids: [] };
  const saved = applyEformSnapshot(record, projectEform(record), context);
  assert.deepEqual(saved.chi_dinh.items, record.chi_dinh.items);
  assert.deepEqual(saved.nguon_du_lieu.filter(item => item.field_path.startsWith("/chi_dinh/items/")), record.nguon_du_lieu.filter((item: { field_path: string }) => item.field_path.startsWith("/chi_dinh/items/")));
  const primary = JSON.parse(fs.readFileSync("docs/task-2/examples/encounter.example.json", "utf8"));
  primary.chan_doan[0].noi_dung.vai_tro = "chinh";
  primary.chan_doan[0].icd = { ...service.danh_muc, catalog_id: "icd-j00", code_system: "ICD-10", code: "J00", display: "Tên ICD" };
  const unchanged = applyEformSnapshot(primary, projectEform(primary), context);
  assert.deepEqual(unchanged.chan_doan, primary.chan_doan);
});

test("no-op save preserves evidence on a previously approved service", () => {
  const record = JSON.parse(fs.readFileSync("docs/task-2/examples/encounter-service.example.json", "utf8"));
  record.chi_dinh.items[0].review = { trang_thai: "chap_nhan", reviewer_id: "doctor-demo-001", reviewed_at: context.now };
  record.chi_dinh.items[0].trang_thai = "da_xac_nhan";
  const saved = applyEformSnapshot(record, projectEform(record), context);
  assert.deepEqual(saved.chi_dinh.items[0].review, record.chi_dinh.items[0].review);
  assert.deepEqual(saved.nguon_du_lieu.filter(item => item.field_path.startsWith("/chi_dinh/items/")), record.nguon_du_lieu.filter((item: { field_path: string }) => item.field_path.startsWith("/chi_dinh/items/")));
});

test("approved AI source displays as reviewed on projection, unapproved remains flagged", () => {
  const record = JSON.parse(fs.readFileSync("docs/task-2/examples/encounter.example.json", "utf8"));
  assert.equal(projectEform(record).fields.ly_do.nguon, "xem");
  for (const source of record.nguon_du_lieu) source.review = { trang_thai: "chap_nhan", reviewer_id: "doctor-demo-001", reviewed_at: context.now };
  assert.equal(projectEform(record).fields.ly_do.nguon, "ai");
});

test("bác sĩ chọn mã ICD cho chẩn đoán AI chưa rõ vai trò thì thay đúng dòng đang hiện, không để lại dòng thừa không mã", () => {
  const withAi = applyEformSnapshot(base(), parseEformSnapshot({ fields: { mo_ta_ban_dau: { value: "viêm họng cấp", nguon: "bs" } }, chiDinh: [], trangThai: "Đang khám" }), context);
  withAi.chan_doan[0].noi_dung.vai_tro = "chua_ro"; // dòng do AI đề xuất
  const shown = projectEform(withAi);
  assert.equal(shown.fields.mo_ta_ban_dau.value, "viêm họng cấp");
  const chosen = applyEformSnapshot(withAi, parseEformSnapshot({ fields: { ...shown.fields, icd_ban_dau: { value: "J02.9", nguon: "bs" }, mo_ta_ban_dau: { value: "Viêm họng cấp tính, không xác định", nguon: "bs" } }, chiDinh: [], trangThai: "Đang khám" }), { ...context, icd: [{ ma: "J02.9", ten: "Viêm họng cấp tính, không xác định" }] });
  assert.equal(chosen.chan_doan.length, 1);
  assert.equal(chosen.chan_doan[0].icd.code, "J02.9");
});

const drugs = [{ ma: "T-1", ten: "Paracetamol 500mg" }, { ma: "T-2", ten: "Amoxicillin 500mg" }];
const drugCtx = { ...context, drugs };
const drugRow = (over: Record<string, unknown> = {}) => ({ ma: "T-1", ten: "Paracetamol 500mg", ham_luong: "500mg", duong_dung: "Uống", lieu_moi_lan: "1 viên", khi_can: false, so_lan_ngay: "3", thoi_diem: "Sau ăn", so_ngay: "5", so_luong_ke: "", ghi_chu: "", nguon: "bs", ung_vien: [], ...over });
const snap = (donThuoc?: unknown[], extra: Record<string, unknown> = {}) => parseEformSnapshot({ fields: {}, chiDinh: [], trangThai: "Đang khám", ...(donThuoc ? { donThuoc } : {}), ...extra });
const saved2 = () => applyEformSnapshot(base(), snap([drugRow(), drugRow({ ma: "T-2", ten: "Amoxicillin 500mg" })]), drugCtx);

test("lưu đơn thuốc: mã trong danh mục, chưa duyệt, nguồn nhập tay", () => {
  const e = saved2();
  assert.equal(e.don_thuoc.de_cap, "co_ke_don");
  assert.equal(e.don_thuoc.items.length, 2);
  assert.equal(e.don_thuoc.items[0].danh_muc.code, "T-1");
  assert.equal(e.don_thuoc.items[0].review.trang_thai, "chua_duyet");
  assert.equal(e.nguon_du_lieu.find(item => item.field_path === "/don_thuoc/items/0")?.nguon, "nhap_tay");
  parseEncounter(e);
});

test("mã thuốc ngoài danh mục bị từ chối; dòng cũ giữ mã khi chỉ sửa liều", () => {
  assert.throws(() => applyEformSnapshot(base(), snap([drugRow({ ma: "X-9" })]), drugCtx), /Thuốc không có trong danh mục\./);
  const e = saved2();
  const edited = snap(projectEform(e).donThuoc!.map(row => ({ ...row, lieu_moi_lan: "2 viên" })));
  const again = applyEformSnapshot(e, edited, { ...context, drugs: [] });
  assert.equal(again.don_thuoc.items[0].danh_muc.code, "T-1");
  assert.equal(again.don_thuoc.items[0].noi_dung.lieu_moi_lan, "2 viên");
});

test("snapshot không có donThuoc thì không xoá đơn đã lưu", () => {
  const e = saved2();
  e.don_thuoc.items[0].review = { trang_thai: "chap_nhan", reviewer_id: "doctor-demo", reviewed_at: now };
  const after = applyEformSnapshot(e, snap(undefined, { donThuocDeCap: "khong_ke_don" }), drugCtx);
  assert.equal(after.don_thuoc.items.length, 2);
  assert.equal(after.don_thuoc.de_cap, "co_ke_don");
  assert.deepEqual(after.don_thuoc.items[0].review, e.don_thuoc.items[0].review);
});

test("đề cập đơn thuốc: rỗng + không kê, rỗng mặc định chưa đề cập, có dòng thì co_ke_don", () => {
  assert.equal(applyEformSnapshot(base(), snap([], { donThuocDeCap: "khong_ke_don" }), drugCtx).don_thuoc.de_cap, "khong_ke_don");
  assert.equal(applyEformSnapshot(base(), snap([]), drugCtx).don_thuoc.de_cap, "chua_de_cap");
  assert.equal(applyEformSnapshot(base(), snap([drugRow()], { donThuocDeCap: "khong_ke_don" }), drugCtx).don_thuoc.de_cap, "co_ke_don");
});

test("duyệt dòng thuốc giữ khi không đổi, về chưa duyệt khi sửa; dòng mới chưa duyệt", () => {
  const e = saved2();
  for (const item of e.don_thuoc.items) item.review = { trang_thai: "chap_nhan", reviewer_id: "doctor-demo", reviewed_at: now };
  const same = applyEformSnapshot(e, snap(projectEform(e).donThuoc), drugCtx);
  assert.equal(same.don_thuoc.items[0].review.trang_thai, "chap_nhan");
  assert.equal(same.don_thuoc.items[1].review.trang_thai, "chap_nhan");
  const rows = projectEform(e).donThuoc!;
  const changed = applyEformSnapshot(e, snap([{ ...rows[0], lieu_moi_lan: "2 viên" }, rows[1], drugRow({ ma: "", ten: "Thuốc tự gõ" })]), drugCtx);
  assert.equal(changed.don_thuoc.items[0].review.trang_thai, "chua_duyet");
  assert.equal(changed.don_thuoc.items[1].review.trang_thai, "chap_nhan");
  assert.equal(changed.don_thuoc.items[2].review.trang_thai, "chua_duyet");
});

test("vòng projectEform giữ dữ liệu, ung_vien rỗng, nguồn thuốc không bao giờ ai", () => {
  const e = saved2();
  const view = projectEform(e);
  assert.ok(view.donThuoc!.every(row => row.nguon === "xem" && row.ung_vien.length === 0));
  assert.equal(view.donThuocDeCap, "co_ke_don");
  e.don_thuoc.items[0].review = { trang_thai: "chap_nhan", reviewer_id: "doctor-demo", reviewed_at: now };
  const approved = projectEform(e).donThuoc!;
  assert.equal(approved[0].nguon, "bs");
  assert.ok(approved.every(row => row.nguon !== ("ai" as string)));
  const back = applyEformSnapshot(e, snap(approved), drugCtx);
  assert.deepEqual(back.don_thuoc.items, e.don_thuoc.items);
  assert.equal(projectEform(base()).donThuocDeCap, "chua_de_cap");
});

test("kiểm tra schema dòng thuốc", () => {
  assert.throws(() => snap([drugRow({ ten: "" })]));
  assert.throws(() => snap([drugRow({ khi_can: "có" })]));
  assert.throws(() => snap(Array.from({ length: 51 }, () => drugRow())));
  assert.doesNotThrow(() => snap(Array.from({ length: 50 }, () => drugRow())));
});

test("bỏ dòng giữa đơn: nguồn dòng sau đánh lại chỉ số, dòng sửa không giữ nguồn cũ", () => {
  const three = applyEformSnapshot(base(), snap([drugRow(), drugRow({ ma: "T-2", ten: "Amoxicillin 500mg" }), drugRow({ ma: "", ten: "Thuốc tự gõ" })]), drugCtx);
  const rows = projectEform(three).donThuoc!;
  const marker = three.nguon_du_lieu.find(item => item.field_path === "/don_thuoc/items/2")!;
  marker.source_system = "dau-van-tay";
  const after = applyEformSnapshot(three, snap([rows[1], rows[2]]), drugCtx);
  const paths = after.nguon_du_lieu.filter(item => item.field_path.startsWith("/don_thuoc/items/"));
  assert.ok(paths.some(item => item.field_path === "/don_thuoc/items/1" && item.source_system === "dau-van-tay"));
  assert.equal(paths.some(item => item.field_path === "/don_thuoc/items/2"), false);
  const edited = applyEformSnapshot(three, snap([rows[1], { ...rows[2], so_ngay: "9" }]), drugCtx);
  assert.equal(edited.nguon_du_lieu.find(item => item.field_path === "/don_thuoc/items/1")?.source_system, "prototype-eform");
});

test("dòng thuốc client gửi nguon \"ai\" (AI soạn từ lời bác sĩ) lưu nguồn ai chưa duyệt; dòng thường vẫn nhập tay", () => {
  const e = applyEformSnapshot(base(), snap([drugRow({ nguon: "ai" })]), drugCtx);
  const nguon = e.nguon_du_lieu.find(item => item.field_path === "/don_thuoc/items/0")!;
  assert.equal(nguon.nguon, "ai");
  assert.equal(nguon.review.trang_thai, "chua_duyet");
  const thuong = applyEformSnapshot(base(), snap([drugRow({ nguon: "bs" })]), drugCtx);
  assert.equal(thuong.nguon_du_lieu.find(item => item.field_path === "/don_thuoc/items/0")?.nguon, "nhap_tay");
});
test("thuốc đang dùng: ô mô tả lưu thành một dòng và nạp lại đúng chữ; chọn NB không có thì xoá", () => {
  const co = applyEformSnapshot(base(), parseEformSnapshot({ fields: {
    thuoc_dang_dung: { value: "NB có", nguon: "bs" },
    thuoc_dang_dung_mo_ta: { value: "Amoxicillin 500mg x 2 viên/ngày", nguon: "bs" },
  }, chiDinh: [], trangThai: "Đang khám" }), context);
  assert.equal(co.phieu_kham.co_thuoc_dang_dung, true);
  assert.deepEqual(co.phieu_kham.thuoc_dang_dung.map(item => item.ten), ["Amoxicillin 500mg x 2 viên/ngày"]);
  parseEncounter(co);
  const lai = projectEform(co);
  assert.equal(lai.fields.thuoc_dang_dung_mo_ta.value, "Amoxicillin 500mg x 2 viên/ngày");
  const khong = applyEformSnapshot(co, parseEformSnapshot({ fields: {
    thuoc_dang_dung: { value: "NB không có", nguon: "bs" },
    thuoc_dang_dung_mo_ta: { value: "Amoxicillin 500mg x 2 viên/ngày", nguon: "bs" },
  }, chiDinh: [], trangThai: "Đang khám" }), context);
  assert.deepEqual(khong.phieu_kham.thuoc_dang_dung, []);
  assert.equal(projectEform(khong).fields.thuoc_dang_dung_mo_ta.value, "");
});
test("thuốc đang dùng do AI tách từng thuốc được giữ nguyên khi chữ không đổi", () => {
  const e = base();
  e.phieu_kham.co_thuoc_dang_dung = true;
  e.phieu_kham.thuoc_dang_dung = [{ ten: "Amoxicillin", ham_luong: "500mg", cach_dung: null, trang_thai: "dang_dung" }, { ten: "Paracetamol", ham_luong: null, cach_dung: "khi sốt", trang_thai: "dang_dung" }];
  const lai = applyEformSnapshot(e, projectEform(e), context);
  assert.deepEqual(lai.phieu_kham.thuoc_dang_dung, e.phieu_kham.thuoc_dang_dung);
});

// ---- Dòng AI / thói quen giữ nhãn và nhắc In sau Lưu, tải lại ----
const ctxThuoc = { ...context, drugs: [{ ma: "TH-1", ten: "Paracetamol" }, { ma: "TH-2", ten: "Alpha choay" }] };
const dongThuoc = (extra: Record<string, unknown>) => ({ ma: "TH-1", ten: "Paracetamol", ham_luong: "", duong_dung: "", lieu_moi_lan: "1 viên", khi_can: false, so_lan_ngay: "3", thoi_diem: "", so_ngay: "5", so_luong_ke: "", ghi_chu: "", nguon: "xem", ung_vien: [], ...extra });

test("dòng thuốc AI soạn: Lưu rồi tải lại vẫn là nguồn ai kèm tu_ai; sửa dòng thì mất nhãn; duyệt thì thành bs", async () => {
  const { demThuocAiChuaXem } = await import("../eform/ai-don-thuoc");
  const luu = applyEformSnapshot(base(), parseEformSnapshot({ fields: {}, chiDinh: [], trangThai: "Đang khám", donThuocDeCap: "co_ke_don", donThuoc: [dongThuoc({ nguon: "ai", tu_ai: true })] }), ctxThuoc);
  const hoSo = luu.nguon_du_lieu.filter(s => s.field_path === "/don_thuoc/items/0");
  assert.deepEqual(hoSo.map(s => s.nguon), ["ai"]);
  const tai = projectEform(parseEncounter(JSON.parse(JSON.stringify(luu)))).donThuoc!;
  assert.equal(tai[0].nguon, "ai");
  assert.equal(tai[0].tu_ai, true);
  assert.equal(demThuocAiChuaXem(tai).length, 1, "In vẫn phải nhắc");
  // Lưu lần hai không đổi gì: nhãn còn
  const hai = applyEformSnapshot(luu, parseEformSnapshot({ fields: {}, chiDinh: [], trangThai: "Đang khám", donThuocDeCap: "co_ke_don", donThuoc: tai }), ctxThuoc);
  assert.equal(projectEform(hai).donThuoc![0].tu_ai, true);
  // Bác sĩ sửa dòng: thành nhập tay
  const sua = applyEformSnapshot(hai, parseEformSnapshot({ fields: {}, chiDinh: [], trangThai: "Đang khám", donThuocDeCap: "co_ke_don", donThuoc: [dongThuoc({ nguon: "sua", tu_ai: true, lieu_moi_lan: "2 viên", id: tai[0].id })] }), ctxThuoc);
  assert.equal(demThuocAiChuaXem(projectEform(sua).donThuoc!).length, 0);
  // Bác sĩ chỉ bấm xem (dòng không đổi, nguồn thành bs): bỏ nhãn AI
  const xem = applyEformSnapshot(hai, parseEformSnapshot({ fields: {}, chiDinh: [], trangThai: "Đang khám", donThuocDeCap: "co_ke_don", donThuoc: [{ ...tai[0], nguon: "bs", tu_ai: undefined }] }), ctxThuoc);
  assert.equal(demThuocAiChuaXem(projectEform(xem).donThuoc!).length, 0);
});

test("dòng thói quen: Lưu rồi tải lại vẫn mang cờ thoi_quen và nguồn xem; không lẫn với AI", async () => {
  const { demThoiQuenChuaXem, demThuocAiChuaXem } = await import("../eform/ai-don-thuoc");
  const luu = applyEformSnapshot(base(), parseEformSnapshot({
    fields: {}, trangThai: "Đang khám", donThuocDeCap: "co_ke_don",
    chiDinh: [{ ma: "DV-1", ten: "Nội soi tai", so_luong: "1", ghi_chu: "", nguon: "xem", thoi_quen: true, ung_vien: [] }],
    donThuoc: [dongThuoc({ thoi_quen: true })],
  }), ctxThuoc);
  const tai = projectEform(parseEncounter(JSON.parse(JSON.stringify(luu))));
  assert.deepEqual(demThoiQuenChuaXem(tai.donThuoc!).map(r => r.ma), ["TH-1"]);
  assert.deepEqual(demThoiQuenChuaXem(tai.chiDinh).map(r => r.ma), ["DV-1"]);
  assert.equal(demThuocAiChuaXem(tai.donThuoc!).length, 0);
  assert.equal(luu.nguon_du_lieu.find(s => s.field_path === "/don_thuoc/items/0")?.nguon, "lich_su");
});

test("khám chuyên khoa: câu đã bắt đầu bằng đúng nhãn thì không thêm nhãn lần nữa", async () => {
  const { specialistText } = await import("./eform");
  const ghep = (tai: string | null, mui: string | null, vom: string | null, hong: string | null) => specialistText({ mo_ta: null, tai, mui, vom, hong });
  assert.equal(ghep("Tai: ống tai sạch", "mũi thông", "vòm : không u", "Họng: đỏ nhẹ"), "Tai: ống tai sạch\nMũi: mũi thông\nvòm : không u\nHọng: đỏ nhẹ");
  // Không phân biệt hoa thường; chữ chỉ giống đầu từ nhưng không có dấu hai chấm vẫn được thêm nhãn
  assert.equal(ghep("TAI: sạch", "Mũi nhẹ sung huyết", null, null), "TAI: sạch\nMũi: Mũi nhẹ sung huyết");
});
