import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import type { ClinicalExtraction } from "../clinical/api";
import { proposeClinicalChanges } from "../clinical/changes";
import { projectEform } from "../clinical/eform";
import { emptyEncounter } from "../clinical/schema";
import { demNhacAi, doanTheoNguonAi, lapKeHoachApAi, locNhoAi, nhanDoan } from "./ap-ket-qua-ai";
import type { Truong } from "./types";

const fixture = (name: string) => JSON.parse(fs.readFileSync(`docs/task-2/examples/${name}.example.json`, "utf8"));
const now = "2026-11-12T10:00:00+07:00";
const base = () => emptyEncounter({ id: "enc-1", patientId: "patient-demo", doctorId: "doctor-demo", now });
/** Ca giả: bác sĩ chỉ nói về họng; tai và khám toàn thân do AI đoán */
const lan = (nguonAi: unknown): ClinicalExtraction => {
  const draft = fixture("ai-output");
  draft.phieu_kham.kham_toan_than = "Tỉnh, tiếp xúc tốt.";
  draft.phieu_kham.kham_chuyen_khoa.tai = "Ống tai thông, màng nhĩ nguyên vẹn.";
  draft.nguon_ai = nguonAi;
  return { run_id: "run-1", draft, transcript: fixture("transcript-service"), provider: "mock", model: "extractive", prompt_version: "1", created_at: now, input_digest: "d", duration_ms: 1 };
};
const NGUON_AI = [
  { field_path: "/phieu_kham/kham_toan_than", nguon: "doan" },
  { field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "doan" },
  { field_path: "/phieu_kham/kham_chuyen_khoa/hong", nguon: "nghe" },
];
const TRONG: Truong = { value: "", nguon: null };
const dauVao = (run: ClinicalExtraction, hienTai: Record<string, Truong> = {}, banLuu: Record<string, Truong> = hienTai, daAiDien = new Set<string>()) => {
  const b = base();
  return { base: b, set: proposeClinicalChanges(b, run), nguonAi: run.draft.nguon_ai, hienTai, banLuu, tomTatHienTai: "", tomTatBanLuu: "", daAiDien };
};

test("nguon_ai: đường dẫn doan ánh xạ sang ô eForm, ô gộp ghi tên phần đoán", () => {
  const doan = doanTheoNguonAi(NGUON_AI as never);
  assert.deepEqual(doan, { kham_toan_than: [], kham_chuyen_khoa: ["Tai"] });
  assert.equal(nhanDoan(doan.kham_toan_than), "AI đoán, chưa nghe thấy");
  assert.match(nhanDoan(doan.kham_chuyen_khoa), /phần Tai/);
});

test("nguon_ai: ô gộp liệt kê đúng các phần đoán dù không có dòng nghe; cả ô chỉ khi đủ 4 phần hoặc ô mô tả chung là đoán", () => {
  const doan = (...phan: string[]) => phan.map((p) => ({ field_path: `/phieu_kham/kham_chuyen_khoa/${p}`, nguon: "doan" as const }));
  assert.deepEqual(doanTheoNguonAi(doan("mui")), { kham_chuyen_khoa: ["Mũi"] });
  // Bác sĩ nói họng (không có dòng nghe nào): nhãn chỉ ghi Tai, Mũi, Vòm
  assert.deepEqual(doanTheoNguonAi(doan("vom", "tai", "mui")), { kham_chuyen_khoa: ["Tai", "Mũi", "Vòm"] });
  assert.equal(nhanDoan(doanTheoNguonAi(doan("tai", "mui", "vom")).kham_chuyen_khoa), "AI đoán phần Tai, Mũi, Vòm, chưa nghe thấy");
  assert.deepEqual(doanTheoNguonAi(doan("tai", "mui", "vom", "hong")), { kham_chuyen_khoa: [] });
  assert.deepEqual(doanTheoNguonAi(doan("mo_ta")), { kham_chuyen_khoa: [] });
  // Phần vừa đoán vừa nghe thì không tính là đoán
  assert.deepEqual(doanTheoNguonAi([...doan("tai"), { field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "nghe" }]), {});
  assert.deepEqual(doanTheoNguonAi([{ field_path: "/phieu_kham/benh_su", nguon: "nghe" }, { field_path: "/phieu_kham/kham_khac", nguon: "nghe" }]), {});
  assert.deepEqual(doanTheoNguonAi(undefined), {});
});

test("áp thẳng: ô trống được điền, nguồn vàng, ô đoán được đánh dấu, chỉ định để lại", () => {
  const kh = lapKeHoachApAi(dauVao(lan(NGUON_AI)));
  assert.equal(kh.truongMoi.ly_do.value, "Đau họng");
  assert.ok(Object.values(kh.truongMoi).every((t) => t.nguon === "xem"));
  assert.match(kh.truongMoi.kham_chuyen_khoa.value, /Họng: Họng đỏ/);
  assert.deepEqual(Object.keys(kh.doan).sort(), ["kham_chuyen_khoa", "kham_toan_than"]);
  assert.equal(kh.oBoQua.length, 0);
  assert.ok(kh.conLai.every((c) => c.field_path.startsWith("/chi_dinh/")));
  assert.ok(kh.chapNhanIds.length > 0);
});

test("không đè ô bác sĩ đã gõ: thay đổi bị bỏ qua và nằm lại trong đề xuất", () => {
  const gõ: Record<string, Truong> = { ly_do: { value: "Bác sĩ tự gõ", nguon: "bs" } };
  const kh = lapKeHoachApAi(dauVao(lan(NGUON_AI), gõ));
  assert.ok(!("ly_do" in kh.truongMoi));
  assert.deepEqual(kh.oBoQua, ["ly_do"]);
  const ly = kh.conLai.find((c) => c.field_path === "/phieu_kham/ly_do_kham");
  assert.ok(ly);
  assert.ok(!kh.chapNhanIds.includes(ly.id));
  assert.equal(kh.truongMoi.benh_su.nguon, "xem");
});

test("không đè ô đang sửa chưa lưu, kể cả ô còn trống trong bản lưu", () => {
  const dangSua = { ly_do: { value: "đang gõ dở", nguon: "bs" as const } };
  const kh = lapKeHoachApAi(dauVao(lan(NGUON_AI), dangSua, { ly_do: TRONG }));
  assert.ok(!("ly_do" in kh.truongMoi));
  assert.deepEqual(kh.oBoQua, ["ly_do"]);
});

test("ô AI đoán lần trước được AI điền lại khi bác sĩ nói tới; ô vàng không phải của AI thì giữ", () => {
  const hien: Record<string, Truong> = { ly_do: { value: "mẫu", nguon: "xem" }, kham_toan_than: { value: "Tỉnh táo.", nguon: "xem" } };
  const kh = lapKeHoachApAi(dauVao(lan(NGUON_AI), hien, hien, new Set(["kham_toan_than"])));
  assert.equal(kh.truongMoi.kham_toan_than.value, "Tỉnh, tiếp xúc tốt.");
  assert.ok(!("ly_do" in kh.truongMoi));
});

test("kế hoạch khớp hồ sơ máy chủ: ô mới đúng như projectEform sau khi chấp nhận các thay đổi đã chọn", async () => {
  const { applyClinicalChanges } = await import("../clinical/changes");
  const v = dauVao(lan(NGUON_AI));
  const kh = lapKeHoachApAi(v);
  const sau = projectEform(applyClinicalChanges(v.base, v.set, kh.chapNhanIds, { now, doctorId: "d", newId: (() => { let n = 0; return () => `x-${++n}`; })() })).fields;
  for (const [id, t] of Object.entries(kh.truongMoi)) assert.equal(sau[id].value, t.value);
});

test("nhắc In: đếm cả ô đoán, ô đoán xếp trước, ô đã sửa không còn là đoán", () => {
  const fields: Record<string, Truong> = {
    ly_do: { value: "a", nguon: "xem" },
    kham_toan_than: { value: "b", nguon: "xem" },
    kham_chuyen_khoa: { value: "c", nguon: "sua" },
    benh_su: { value: "d", nguon: "bs" },
  };
  const doan = { kham_toan_than: [], kham_chuyen_khoa: ["Tai"] };
  const r = demNhacAi(fields, doan);
  assert.deepEqual(r.chuaXem, ["kham_toan_than", "ly_do"]);
  assert.deepEqual(r.doan, ["kham_toan_than"]);
});

test("nhớ ô AI trên máy: chỉ giữ ô còn vàng và có chữ", () => {
  const fields: Record<string, Truong> = { a: { value: "x", nguon: "xem" }, b: { value: "y", nguon: "sua" }, c: { value: "", nguon: "xem" } };
  assert.deepEqual(locNhoAi({ dien: ["a", "b", "c"], doan: { a: [], b: [] } }, fields), { dien: ["a"], doan: { a: [] } });
  assert.deepEqual(locNhoAi(null, fields), { dien: [], doan: {} });
});

test("số đo: demLuot đếm ô đoán riêng, nằm trong số ô AI điền", async () => {
  const { demLuot } = await import("./do-luong");
  const fields: Record<string, Truong> = { ly_do: { value: "a", nguon: "xem" }, kham_toan_than: { value: "b", nguon: "xem" } };
  const daDien = [{ id: "ly_do", nhan: "ly_do", nguon: "xem" as const }, { id: "kham_toan_than", nhan: "kham_toan_than", nguon: "xem" as const, doan: true }];
  const dem = demLuot(fields, daDien, 0, [], [], [], "");
  assert.equal(dem.so_truong_ai_dien, 2);
  assert.equal(dem.so_truong_doan, 1);
  assert.equal(dem.so_canh_bao, 2);
});

// Ca có chẩn đoán và chỉ định bác sĩ nói: danh mục giả nhỏ, ICD thật của dữ liệu mẫu
const DICH_VU = [{ ma: "NS01", ten: "Nội soi tai mũi họng" }, { ma: "NS02", ten: "Nội soi tai" }];
const icdDuLieu = () => ({
  icd10: JSON.parse(fs.readFileSync("data/eform/icd10.json", "utf8")),
  quyTac: JSON.parse(fs.readFileSync("data/eform/quy-tac.json", "utf8")),
});
const lanCoChanDoan = (moTa: string, dichVu: string[] = []): ClinicalExtraction => {
  const run = lan(NGUON_AI);
  run.draft.phieu_kham.chan_doan = [{ giai_doan: "ban_dau", mo_ta: moTa, muc_do_khang_dinh: "xac_dinh", vai_tro: "chinh" }];
  run.draft.chi_dinh = { de_cap: dichVu.length ? "co_chi_dinh" : "chua_de_cap", chan_doan_lich_su_lam_sang: null, items: dichVu.map((ten) => ({ ten_dich_vu: ten, so_luong: null, ghi_chu: null, vi_tri: null, ben: null, ly_do_chi_dinh: null, muc_do_khan: null, hanh_dong: "de_nghi_moi" as const })) };
  return run;
};
const dauVaoDv = (run: ClinicalExtraction, them: Partial<ReturnType<typeof dauVao>> & Record<string, unknown> = {}) => {
  const b = base();
  return { ...dauVao(run), base: b, set: proposeClinicalChanges(b, run, DICH_VU), icd: icdDuLieu(), ...them };
};

test("chẩn đoán chính AI: khớp chắc một mã ICD thì điền ô mã (vàng), ô chữ để trống", () => {
  const kh = lapKeHoachApAi(dauVaoDv(lanCoChanDoan("viêm thanh quản cấp")));
  assert.deepEqual(kh.truongMoi.icd_ban_dau, { value: "J04.0", nguon: "xem" });
  assert.ok(!("mo_ta_ban_dau" in kh.truongMoi));
  assert.ok(!kh.conLai.some((c) => c.field_path.startsWith("/chan_doan/")));
});

test("chẩn đoán chính AI: không khớp chắc mã thì ghi chữ vào ô 'không tìm được mã', không đoán mã", () => {
  const kh = lapKeHoachApAi(dauVaoDv(lanCoChanDoan("bệnh lạ chưa có tên")));
  assert.equal(kh.truongMoi.mo_ta_ban_dau.value, "bệnh lạ chưa có tên");
  assert.equal(kh.truongMoi.mo_ta_ban_dau.nguon, "xem");
  assert.ok(!("icd_ban_dau" in kh.truongMoi));
});

test("chẩn đoán AI không đè chẩn đoán bác sĩ đã nhập (mã hoặc chữ)", () => {
  const goMa: Record<string, Truong> = { icd_ban_dau: { value: "J03.9", nguon: "bs" } };
  const a = lapKeHoachApAi(dauVaoDv({ ...lanCoChanDoan("viêm thanh quản cấp") }, { hienTai: goMa, banLuu: goMa }));
  assert.ok(!("icd_ban_dau" in a.truongMoi) && !("mo_ta_ban_dau" in a.truongMoi));
  assert.ok(a.oBoQua.includes("icd_ban_dau"));
  assert.ok(a.conLai.some((c) => c.field_path.startsWith("/chan_doan/")));
  const goChu: Record<string, Truong> = { mo_ta_ban_dau: { value: "viêm họng", nguon: "bs" } };
  const b = lapKeHoachApAi(dauVaoDv(lanCoChanDoan("viêm thanh quản cấp"), { hienTai: goChu, banLuu: goChu }));
  assert.ok(!("icd_ban_dau" in b.truongMoi));
  assert.ok(b.conLai.some((c) => c.field_path.startsWith("/chan_doan/")));
});

test("sau khi AI điền mã ICD chính, tự điền theo thói quen chạy được với mã đó", async () => {
  const { tuDienThoiQuen } = await import("./ai-don-thuoc");
  const kh = lapKeHoachApAi(dauVaoDv(lanCoChanDoan("viêm thanh quản cấp")));
  const ma = kh.truongMoi.icd_ban_dau.value;
  const dichVu = { ma: "NS01", ten: "Nội soi tai mũi họng" };
  const danDaKe = [1, 2].map((i) => ({ id: `d${i}`, thoi_diem: `2026-11-0${i}T09:00:00+07:00`, icd_chinh: ma, chi_dinh: [{ ma: dichVu.ma, ten: dichVu.ten, so_luong: "1", ghi_chu: "" }], don_thuoc: [], loi_dan: "" }));
  const tq = tuDienThoiQuen({ maIcdChinh: [ma], thoiQuen: danDaKe, danhMuc: { dichVu: DICH_VU, thuoc: [] }, chiDinhHienTai: [], thuocHienTai: [] });
  assert.deepEqual(tq.chiDinhThem.map((row) => row.ma), ["NS01"]);
});

test("chỉ định AI khớp chắc: áp thẳng vào tab Chỉ định, nhãn AI, kèm mã do code gán và được ghi nhận chấp nhận", () => {
  const kh = lapKeHoachApAi(dauVaoDv(lanCoChanDoan("viêm thanh quản cấp", ["nội soi tai mũi họng"])));
  assert.equal(kh.chiDinhMoi.length, 1);
  assert.deepEqual([kh.chiDinhMoi[0].ma, kh.chiDinhMoi[0].nguon, kh.chiDinhMoi[0].tu_ai], ["NS01", "ai", true]);
  assert.ok(!kh.conLai.some((c) => c.field_path.startsWith("/chi_dinh/items/")));
  const cd = dauVaoDv(lanCoChanDoan("viêm thanh quản cấp", ["nội soi tai mũi họng"])).set.changes.find((c) => c.field_path.startsWith("/chi_dinh/items/"))!;
  assert.ok(kh.chapNhanIds.includes(cd.id));
});

test("chỉ định AI: không khớp chắc hoặc trùng dòng đã có thì vẫn để ở đề xuất", () => {
  const khongKhop = lapKeHoachApAi(dauVaoDv(lanCoChanDoan("viêm thanh quản cấp", ["dịch vụ không có trong danh mục xyz"])));
  assert.equal(khongKhop.chiDinhMoi.length, 0);
  assert.equal(khongKhop.conLai.filter((c) => c.field_path.startsWith("/chi_dinh/items/")).length, 1);
  const daCo = [{ ma: "NS01", ten: "Nội soi tai mũi họng", so_luong: "1", ghi_chu: "", nguon: "bs" as const, ung_vien: [] }];
  const trung = lapKeHoachApAi(dauVaoDv(lanCoChanDoan("viêm thanh quản cấp", ["nội soi tai mũi họng"]), { chiDinhHienTai: daCo }));
  assert.equal(trung.chiDinhMoi.length, 0);
  assert.equal(trung.conLai.filter((c) => c.field_path.startsWith("/chi_dinh/items/")).length, 1);
});

test("nhắc In: dòng chỉ định AI chưa xem được đếm, dòng đã sửa hoặc không mã thì không", async () => {
  const { demChiDinhAiChuaXem } = await import("./ai-don-thuoc");
  const dong = (nguon: "ai" | "sua" | "xem", ma = "NS01", tuAi = true) => ({ ma, ten: "x", so_luong: "", ghi_chu: "", nguon, tu_ai: tuAi, ung_vien: [] });
  assert.equal(demChiDinhAiChuaXem([dong("ai"), dong("xem"), dong("sua"), dong("ai", ""), dong("xem", "NS01", false)]).length, 2);
});
