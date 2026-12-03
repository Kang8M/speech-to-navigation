import assert from "node:assert/strict";
import { test } from "node:test";
import type { Draft } from "@/shared/types";
import { buildUserPrompt } from "./prompt";

const MAU: Draft = { phieu_kham: { benh_su: "Đau tai [phải|trái] [số] ngày" }, chi_dinh: [], ke_don: [] };

test("không có mẫu thì prompt như cũ", () => {
  assert.equal(buildUserPrompt("abc"), "<tom_tat>\nabc\n</tom_tat>");
});

test("có mẫu thì kèm <phieu_mau> và JSON mẫu", () => {
  const prompt = buildUserPrompt("tai T, 3n", undefined, MAU);
  assert.ok(prompt.startsWith("<tom_tat>\ntai T, 3n\n</tom_tat>"));
  assert.ok(prompt.includes(`<phieu_mau>\n${JSON.stringify(MAU)}\n</phieu_mau>`));
  assert.ok(prompt.includes("giữ nguyên cả ngoặc"));
});

test("lỗi lần trước vẫn được nối khi có mẫu", () => {
  assert.ok(buildUserPrompt("x", "thiếu trường", MAU).includes("Lần trả lời trước không hợp lệ (thiếu trường)"));
});

import { loadForms, loadVietTat } from "@/server/du-lieu/config";
import type { GoTat } from "@/shared/eform/go-tat";
import { buildSystemPrompt, gomVanMau } from "./prompt";
import { buildDraftZod, buildJsonSchema, chuanNguonAi, tachNguonAi } from "./schema";
import { extractDraftNguon } from "./llm";
import { loadCases, loadCatalogs, loadRules } from "@/server/du-lieu/config";

const forms = loadForms();
const vietTat = loadVietTat();
const VAN_MAU: GoTat[] = [
  { ma: "mbt", o: "kham_chuyen_khoa", noi_dung: "Hốc mũi thông thoáng, niêm mạc hồng." },
  { ma: "hbt", o: "kham_chuyen_khoa", noi_dung: "Họng không đỏ, amidan không to." },
  { ma: "dt", o: "huong_dieu_tri", noi_dung: "Uống thuốc kháng sinh 500 mg ngày 2 lần." },
  { ma: "ld", o: "loi_dan", noi_dung: "Giữ ấm cổ, uống nhiều nước." },
  { ma: "kk", o: "kham_khac", noi_dung: "Ô không có trong schema." },
  { ma: "x", o: "tu", noi_dung: "từ ngắn" },
];

test("không truyền tuỳ chọn thì prompt hệ thống như cũ", () => {
  assert.equal(buildSystemPrompt(forms, vietTat, {}), buildSystemPrompt(forms, vietTat));
  assert.ok(!buildSystemPrompt(forms, vietTat).includes("Văn mẫu của bác sĩ"));
  assert.ok(!buildSystemPrompt(forms, vietTat).includes("nguon_ai"));
});

test("văn mẫu gom theo ô, bỏ câu giống đơn thuốc và ô ngoài schema", () => {
  const gom = gomVanMau(forms, VAN_MAU);
  assert.deepEqual(gom.map((o) => o.id), ["kham_chuyen_khoa", "loi_dan"]);
  const system = buildSystemPrompt(forms, vietTat, { vanMau: VAN_MAU });
  assert.ok(system.includes("Hốc mũi thông thoáng, niêm mạc hồng."));
  assert.ok(system.includes("Giữ ấm cổ, uống nhiều nước."));
  assert.ok(!system.includes("500 mg ngày 2 lần"));
  assert.ok(!system.includes("Ô không có trong schema"));
  assert.ok(system.includes("không phải sự kiện"));
});

test("cờ nguon_ai vào schema và prompt; không bật thì không có", () => {
  assert.ok(!("nguon_ai" in (buildJsonSchema(forms).properties as object)));
  const schema = buildJsonSchema(forms, true);
  assert.ok((schema.required as string[]).includes("nguon_ai"));
  const pk = (schema.properties as Record<string, { properties: Record<string, { properties: Record<string, unknown> }> }>).nguon_ai.properties.phieu_kham;
  assert.ok(pk.properties.benh_su && !pk.properties.ma_icd);
  assert.ok(!("ke_don" in (schema.properties as Record<string, { properties: Record<string, unknown> }>).nguon_ai.properties), "phiếu nhiều dòng không có cờ");
  assert.ok(buildSystemPrompt(forms, vietTat, { nguonAi: true }).includes("Cờ nguon_ai"));
});

test("tách cờ: ô có chữ thiếu cờ là doan, ô trống bỏ cờ, schema không nhận cờ lạ", () => {
  const raw = { phieu_kham: { benh_su: "Đau tai", loi_dan: "Giữ khô tai", hen_tai_kham: null }, chi_dinh: [], ke_don: [],
    nguon_ai: { phieu_kham: { benh_su: "nghe", loi_dan: null, hen_tai_kham: "nghe" } } };
  const { draft, nguon_ai } = tachNguonAi(raw, forms);
  assert.ok(!("nguon_ai" in draft));
  assert.deepEqual(nguon_ai.phieu_kham, { benh_su: "nghe", loi_dan: "doan" });
  assert.equal(buildDraftZod(forms, true).safeParse({ ...raw, nguon_ai: { phieu_kham: { benh_su: "bịa" } } }).success, false);
  assert.deepEqual(chuanNguonAi({ phieu_kham: { benh_su: "x" } }, forms, undefined, "nghe").phieu_kham, { benh_su: "nghe" });
});

test("mock: bật nguonAi thì mọi ô có chữ là nghe, tắt thì không có cờ", async () => {
  const ctx = { forms, catalogs: loadCatalogs(), vietTat, rules: loadRules(), cases: loadCases() };
  const text = "Bệnh sử đau tai phải 3 ngày";
  const bat = await extractDraftNguon(text, ctx, { provider: "mock", ruleOnly: true, nguonAi: true });
  const flags = bat.nguon_ai?.phieu_kham ?? {};
  assert.ok(Object.keys(flags).length > 0 && Object.values(flags).every((v) => v === "nghe"));
  assert.equal((await extractDraftNguon(text, ctx, { provider: "mock", ruleOnly: true })).nguon_ai, undefined);
});

test("văn mẫu + nguon_ai thì prompt cho phép doan đúng chỗ và vẫn cấm bịa", () => {
  const system = buildSystemPrompt(forms, vietTat, { vanMau: VAN_MAU, nguonAi: true });
  assert.ok(system.includes('ghi nguon_ai = "doan"'));
  assert.ok(system.includes("kham_toan_than, kham_chuyen_khoa"));
  assert.ok(system.includes("nguyên văn một câu"));
  assert.ok(system.includes("Tuyệt đối không dùng \"doan\" cho chẩn đoán, ICD, mã"));
  assert.ok(system.includes("Ngoại lệ duy nhất cho ô chưa được nhắc tới"));
  assert.ok(!system.includes("không điền ô mà bác sĩ không nhắc tới"));
  // chỉ văn mẫu hoặc chỉ cờ thì chưa mở doan
  assert.ok(!buildSystemPrompt(forms, vietTat, { vanMau: VAN_MAU }).includes('nguon_ai = "doan"'));
  assert.ok(!buildSystemPrompt(forms, vietTat, { nguonAi: true }).includes('nguon_ai = "doan"'));
});

test("mock có văn mẫu: ô khám trống được điền câu bình thường gắn doan, ô đã có chữ giữ nguyên", async () => {
  const ctx = { forms, catalogs: loadCatalogs(), vietTat, cases: loadCases(), rules: loadRules() };
  const vanMau: GoTat[] = [
    { ma: "ttbt", o: "kham_toan_than", noi_dung: "Tỉnh, tiếp xúc tốt." },
    { ma: "tbt", o: "kham_chuyen_khoa", noi_dung: "Tai: ống tai sạch," },
    { ma: "mbt", o: "kham_chuyen_khoa", noi_dung: "Mũi: khe mũi sạch." },
    { ma: "ldmh", o: "loi_dan", noi_dung: "Giữ ấm cổ." },
  ];
  const ketQua = await extractDraftNguon("đau họng hai ngày", ctx, { provider: "mock", ruleOnly: true, nguonAi: true, vanMau });
  const phieu = (ketQua.draft.phieu_kham ?? {}) as Record<string, unknown>;
  assert.equal(phieu.kham_toan_than, "Tỉnh, tiếp xúc tốt.");
  assert.equal(phieu.kham_chuyen_khoa, "Tai: ống tai sạch\nMũi: khe mũi sạch.");
  assert.equal(ketQua.nguon_ai?.phieu_kham?.kham_toan_than, "doan");
  assert.equal(ketQua.nguon_ai?.phieu_kham?.kham_chuyen_khoa, "doan");
  assert.equal(phieu.loi_dan ?? null, null, "ô khác không được điền");
  const khongVanMau = await extractDraftNguon("đau họng hai ngày", ctx, { provider: "mock", ruleOnly: true, nguonAi: true });
  assert.ok(Object.values(khongVanMau.nguon_ai?.phieu_kham ?? {}).every((v) => v === "nghe"));
});
