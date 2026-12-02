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

test("nguon_ai: ô gộp chỉ có phần đoán thì cả ô là đoán; không có cờ thì không ô nào là đoán", () => {
  assert.deepEqual(doanTheoNguonAi([{ field_path: "/phieu_kham/kham_chuyen_khoa/mui", nguon: "doan" }]), { kham_chuyen_khoa: [] });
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
