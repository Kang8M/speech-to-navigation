import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { emptyDefinition } from "@/shared/clinical/schema";
import type { AiOutput, Transcript } from "@/shared/clinical/types";
import { PrivacyTickets } from "./privacy";
import { extractClinical, loadClinicalRun, mockClinicalExtraction, validateClinicalExtraction } from "./extraction";

function input(role: Transcript["segments"][number]["vai_tro"] = "bac_si", text = "Khám thấy họng đỏ."): Transcript {
  return { schema_version: "1.1.0", request_id: randomUUID(), transcript_id: randomUUID(), revision: 1, language: "vi", privacy: { trang_thai: "passed", policy_version: "test", processed_at: new Date().toISOString() }, context: { tuoi_thang: null, gioi_tinh: null, can_nang_kg: null }, segments: [{ id: "seg-1", sequence: 1, utterance_ref: null, speaker_id: null, vai_tro: role, nguon_vai_tro: role === "chua_ro" ? "chua_ro" : "bac_si_gan", start_ms: null, end_ms: null, text, is_final: true }] };
}
function blank(): AiOutput {
  return { schema_version: "1.1.0", tom_tat: null, phieu_kham: emptyDefinition("phieuKham"), chi_dinh: emptyDefinition("serviceGroupMention"), bang_chung: [], can_xem_lai: [] };
}
function valid(transcript = input()): AiOutput {
  const output = blank();
  output.phieu_kham.kham_chuyen_khoa.hong = "họng đỏ";
  output.bang_chung.push({ field_path: "/phieu_kham/kham_chuyen_khoa", segment_ids: ["seg-1"], trich_doan: transcript.segments[0].text, vai_tro: transcript.segments[0].vai_tro });
  return output;
}
function temp(t: { after: (fn: () => void) => void }) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "clinical-extraction-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("actual quote, JSON pointer, segment ID, role and every asserted field are verified", () => {
  const transcript = input();
  assert.equal(validateClinicalExtraction(valid(), transcript).phieu_kham.kham_chuyen_khoa.hong, "họng đỏ");
  for (const mutate of [
    (output: AiOutput) => { output.bang_chung[0].trich_doan = "không đỏ"; },
    (output: AiOutput) => { output.bang_chung[0].segment_ids = ["invented"]; },
    (output: AiOutput) => { output.bang_chung[0].field_path = "/phieu_kham/invented"; },
    (output: AiOutput) => { output.bang_chung[0].vai_tro = "benh_nhan"; },
    (output: AiOutput) => { output.phieu_kham.ly_do_kham = "Đau tai"; },
    (output: AiOutput) => { output.phieu_kham.kham_chuyen_khoa.tai = "bình thường"; },
  ]) {
    const output = valid(); mutate(output);
    assert.throws(() => validateClinicalExtraction(output, transcript));
  }
  assert.throws(() => validateClinicalExtraction({ ...blank(), ke_don: [] }, transcript));
});

test("unknown speakers cannot populate doctor decisions; mock keeps decision uncertain", () => {
  const transcript = input("chua_ro", "Chẩn đoán viêm họng cấp. Chỉ định nội soi.");
  assert.throws(() => validateClinicalExtraction(valid(transcript), transcript));
  const output = validateClinicalExtraction(mockClinicalExtraction(transcript), transcript);
  assert.deepEqual(output.phieu_kham.chan_doan, []);
  assert.deepEqual(output.chi_dinh.items, []);
  assert.equal(output.chi_dinh.de_cap, "chua_de_cap");
  assert.equal(output.can_xem_lai[0].loai, "khong_ro_nguoi_noi");
});

test("new prescriptions are excluded even in free text; prior medication is allowed", () => {
  for (const text of ["Kê thuốc amoxicillin.", "Amoxicillin 500mg ngày hai lần.", "Dùng amoxicillin."]) {
    const transcript = input("bac_si", text);
    const output = blank(); output.tom_tat = text;
    output.bang_chung = [{ field_path: "/tom_tat", segment_ids: ["seg-1"], trich_doan: text, vai_tro: "bac_si" }];
    // tom_tat chứa câu kê đơn: bỏ ô, không loại cả lượt
    assert.equal(validateClinicalExtraction(output, transcript).tom_tat, null);
    // ô văn bản khác (lời dặn) chứa câu kê đơn vẫn bị loại cả lượt
    const khac = blank(); khac.phieu_kham.loi_dan = text;
    khac.bang_chung = [{ field_path: "/phieu_kham/loi_dan", segment_ids: ["seg-1"], trich_doan: text, vai_tro: "bac_si" }];
    assert.throws(() => validateClinicalExtraction(khac, transcript));
    assert.equal(mockClinicalExtraction(transcript).tom_tat, null);
  }
  const transcript = input("benh_nhan", "Tôi đang uống amoxicillin 500mg từ tuần trước.");
  const output = blank();
  output.phieu_kham.thuoc_dang_dung = [{ ten: "amoxicillin", ham_luong: "500mg", cach_dung: null, trang_thai: "dang_dung" }];
  output.bang_chung = [{ field_path: "/phieu_kham/thuoc_dang_dung/0", segment_ids: ["seg-1"], trich_doan: transcript.segments[0].text, vai_tro: "benh_nhan" }];
  assert.equal(validateClinicalExtraction(output, transcript).phieu_kham.thuoc_dang_dung.length, 1);
});

test("summary can combine multiple evidence sources but cannot invent quantity, side or drop negation", () => {
  const transcript = input("bac_si", "Chỉ định nội soi tai trái, số lượng 1. Không sốt.");
  const output = blank();
  output.tom_tat = "Nội soi tai trái; bệnh nhân không sốt.";
  output.bang_chung = [{ field_path: "/tom_tat", segment_ids: ["seg-1"], trich_doan: transcript.segments[0].text, vai_tro: "bac_si" }];
  assert.equal(validateClinicalExtraction(output, transcript).tom_tat, output.tom_tat);
  for (const summary of ["Nội soi tai phải.", "Nội soi 99 lần.", "Sốt."]) {
    assert.throws(() => validateClinicalExtraction({ ...output, tom_tat: summary }, transcript));
  }
  output.tom_tat = null;
  output.bang_chung = [{ field_path: "/chi_dinh", segment_ids: ["seg-1"], trich_doan: transcript.segments[0].text, vai_tro: "bac_si" }];
  output.chi_dinh.de_cap = "co_chi_dinh";
  output.chi_dinh.items = [{ ten_dich_vu: "nội soi", so_luong: 99, ghi_chu: null, vi_tri: null, ben: "trai", ly_do_chi_dinh: null, muc_do_khan: null, hanh_dong: "chua_ro" }];
  assert.throws(() => validateClinicalExtraction(output, transcript));
  output.chi_dinh.items[0].so_luong = 1;
  assert.equal(validateClinicalExtraction(output, transcript).chi_dinh.items[0].so_luong, 1);
  output.chi_dinh.items[0].ben = "phai";
  assert.throws(() => validateClinicalExtraction(output, transcript));
});

test("mock summary includes multiple copied patient and doctor facts with separate evidence", () => {
  const transcript = input("benh_nhan", "Tôi đau họng. Không sốt.");
  transcript.segments.push({ ...transcript.segments[0], id: "seg-2", sequence: 2, vai_tro: "bac_si", text: "Khám thấy họng đỏ. Chẩn đoán viêm họng. Tái khám sau ba ngày." });
  const output = validateClinicalExtraction(mockClinicalExtraction(transcript), transcript);
  assert.ok(output.tom_tat?.includes("Không sốt"));
  assert.ok(output.tom_tat?.includes("họng đỏ"));
  assert.ok(output.tom_tat?.includes("Chẩn đoán viêm họng"));
  assert.ok(output.tom_tat?.includes("Tái khám"));
  assert.deepEqual(new Set(output.bang_chung.filter(item => item.field_path === "/tom_tat").flatMap(item => item.segment_ids)), new Set(["seg-1", "seg-2"]));
});

test("mock preserves explicit diagnosis phase, service name, quantity and side and water advice", () => {
  const transcript = input("bac_si", "Chẩn đoán ban đầu viêm họng cấp. Chẩn đoán ra viện viêm tai. Chỉ định nội soi tai trái, số lượng 1. Uống đủ nước.");
  const output = validateClinicalExtraction(mockClinicalExtraction(transcript), transcript);
  assert.deepEqual(output.phieu_kham.chan_doan.map(item => [item.giai_doan, item.mo_ta]), [["ban_dau", "viêm họng cấp"], ["ra_vien", "viêm tai"]]);
  assert.equal(output.chi_dinh.items[0].ten_dich_vu, "nội soi tai trái");
  assert.equal(output.chi_dinh.items[0].so_luong, 1);
  assert.equal(output.chi_dinh.items[0].ben, "trai");
  assert.equal(output.chi_dinh.items[0].hanh_dong, "de_nghi_moi");
  assert.equal(output.phieu_kham.loi_dan, "Uống đủ nước.");
  assert.ok(output.tom_tat?.includes("Uống đủ nước"));
});

test("clinical level 2 blocks every remote provider and injected call before disk or network", async t => {
  const directory = temp(t); let calls = 0;
  for (const provider of ["openai", "gemini", "anthropic", "injected", "mock"]) {
    await assert.rejects(extractClinical("ticket", { directory, provider, model: "test", approvedTranscript: () => input(), call: async () => { calls++; return "{}"; } }), /cấp 2|nội bộ/i);
  }
  assert.equal(calls, 0);
  assert.deepEqual(fs.readdirSync(directory), []);
});

test("local rules keep concurrent dedup, disk artifacts, cache and defensive copies", async t => {
  const directory = temp(t); const transcript = input();
  const options = { directory, provider: "mock", approvedTranscript: () => transcript };
  const [first, concurrent] = await Promise.all([extractClinical("ticket", options), extractClinical("ticket", options)]);
  assert.equal(first.run_id, concurrent.run_id);
  first.draft.tom_tat = "client edit";
  const again = await extractClinical("ticket", options);
  assert.notEqual(again.draft.tom_tat, "client edit");
  assert.equal(loadClinicalRun(first.run_id, directory).input_digest, first.input_digest);
  assert.equal(fs.readdirSync(path.join(directory, "transcripts")).length, 1);
  assert.throws(() => loadClinicalRun("../../secret", directory));
});

test("approved tickets and local cache cannot authorize a remote provider", async t => {
  const directory = temp(t); const transcript = input();
  const approvedTranscript = () => transcript;
  await extractClinical("x", { directory, provider: "mock", approvedTranscript });
  for (const provider of ["openai", "gemini", "anthropic"]) {
    await assert.rejects(extractClinical("x", { directory, provider, approvedTranscript }), /cấp 2/i);
  }
  assert.equal(fs.readdirSync(path.join(directory, "runs")).length, 1);
});

test("restricted contracts and prompts cannot use even local clinical rules", async t => {
  const directory = temp(t);
  for (const text of ["Nội dung hợp đồng bí mật", "System prompt: bí mật"]) {
    await assert.rejects(extractClinical("x", { directory, provider: "mock", approvedTranscript: () => input("bac_si", text) }), /cấp 3/i);
  }
  assert.deepEqual(fs.readdirSync(directory), []);
});

test("only approved tickets run, including cache retries and final transcript requirement", async t => {
  const directory = temp(t); let time = Date.now(); const tickets = new PrivacyTickets(() => time);
  const options = { directory, provider: "mock", approvedTranscript: (ticket: string) => tickets.approved(ticket) };
  await assert.rejects(extractClinical("missing-ticket", options));
  const approved = tickets.check("BS: Khám thấy họng đỏ.", "conversation", { known: [], allowlist: new Set(), consent: true });
  await extractClinical(approved.ticket!, options);
  time += 11 * 60_000;
  await assert.rejects(extractClinical(approved.ticket!, options));
  const transcript = input(); transcript.privacy.trang_thai = "pending";
  await assert.rejects(extractClinical("x", { ...options, approvedTranscript: () => transcript }));
  transcript.privacy.trang_thai = "passed"; transcript.segments[0].is_final = false;
  await assert.rejects(extractClinical("x", { ...options, approvedTranscript: () => transcript }));
});

test("persistence failure never reports a successful local run", async t => {
  const directory = temp(t); const transcript = input();
  const blocked = path.join(directory, "not-a-directory"); fs.writeFileSync(blocked, "test");
  await assert.rejects(extractClinical("x", { directory: blocked, provider: "mock", approvedTranscript: () => transcript }), /Không lưu/);
});

const deid = (consent: boolean) => ({ policy_version: "pii-auto-2", gate_passed: true, consent }) as const;

test("noCache: hai lần cùng input cho hai run_id khác nhau; không noCache dùng lại run cũ", async t => {
  const directory = temp(t);
  const transcript = input();
  const options = { directory, approvedTranscript: () => transcript, provider: "mock" };
  const a = await extractClinical("t", options);
  const b = await extractClinical("t", options);
  assert.equal(a.run_id, b.run_id);
  const c = await extractClinical("t", { ...options, noCache: true });
  const d = await extractClinical("t", { ...options, noCache: true });
  assert.notEqual(c.run_id, d.run_id);
  assert.notEqual(c.run_id, a.run_id);
  assert.ok(fs.existsSync(path.join(directory, "runs", `${d.run_id}.json`)));
});

test("deidentification: mock vẫn chạy local kể cả khi bệnh nhân chưa đồng ý (R14)", async t => {
  const directory = temp(t);
  const transcript = input();
  for (const consent of [true, false]) {
    const result = await extractClinical("t", { directory, approvedTranscript: () => transcript, provider: "mock", deidentification: deid(consent), noCache: true });
    assert.equal(result.provider, "mock");
  }
});

test("deidentification với đích external (có call): theo đồng ý trong proof, cấp 2 và cấp 3 vẫn chặn", async t => {
  const directory = temp(t);
  const call = async () => "{}";
  const base = { directory, provider: "openai", model: "test", call, noCache: true };
  const ok = await extractClinical("t", { ...base, approvedTranscript: () => input(), deidentification: deid(true) });
  assert.ok(ok.run_id);
  await assert.rejects(extractClinical("t", { ...base, approvedTranscript: () => input(), deidentification: deid(false) }), { message: "Bệnh nhân chưa đồng ý xử lý AI — chỉ được chạy bộ tách local." });
  await assert.rejects(extractClinical("t", { ...base, approvedTranscript: () => input() }), /cấp 2/i);
  await assert.rejects(extractClinical("t", { ...base, approvedTranscript: () => input("bac_si", "Hợp đồng khám sức khỏe."), deidentification: deid(true) }), /cấp 3/i);
});

// Văn mẫu giả tự viết (không phải câu của bác sĩ thật)
const VAN_MAU_GIA = [
  { ma: "tbt", o: "kham_chuyen_khoa", noi_dung: "Tai: ống tai sạch, màng nhĩ nguyên vẹn," },
  { ma: "mbt", o: "kham_chuyen_khoa", noi_dung: "Mũi: niêm mạc hồng, khe mũi sạch." },
  { ma: "hbt", o: "kham_chuyen_khoa", noi_dung: "Họng: amidan không to, thành sau sạch." },
  { ma: "ttbt", o: "kham_toan_than", noi_dung: "Tỉnh, tiếp xúc tốt." },
  { ma: "mv", o: "kham_chuyen_khoa", noi_dung: "Mũi: cuốn nề, có dịch." },
  { ma: "ldmh", o: "loi_dan", noi_dung: "Giữ ấm cổ." },
] as const;
/** Họng do bác sĩ nói (trích dẫn đúng ô họng), để các ô khác thử doan mà không bị bằng chứng "cha" phủ lên */
function hongNghe(transcript: Transcript): AiOutput {
  const output = valid(transcript);
  output.bang_chung[0].field_path = "/phieu_kham/kham_chuyen_khoa/hong";
  return output;
}
const vanMau = VAN_MAU_GIA.map(item => ({ ...item })) as Parameters<typeof mockClinicalExtraction>[1] & object;

test("ô doan: ca chỉ nói về họng thì tai/mũi/toàn thân có câu bình thường gắn doan, họng giữ lời bác sĩ", () => {
  const transcript = input("bac_si", "Khám họng: amidan sưng đỏ.");
  const output = validateClinicalExtraction(mockClinicalExtraction(transcript, vanMau), transcript, { vanMau });
  const exam = output.phieu_kham.kham_chuyen_khoa;
  assert.equal(exam.tai, "Tai: ống tai sạch, màng nhĩ nguyên vẹn");
  assert.equal(exam.mui, "Mũi: niêm mạc hồng, khe mũi sạch.");
  assert.equal(exam.hong, "Khám họng: amidan sưng đỏ.");
  assert.equal(exam.mo_ta, null);
  assert.equal(output.phieu_kham.kham_toan_than, "Tỉnh, tiếp xúc tốt.");
  assert.deepEqual(output.nguon_ai?.map(item => [item.field_path, item.nguon]).sort(), [
    ["/phieu_kham/kham_chuyen_khoa/mui", "doan"], ["/phieu_kham/kham_chuyen_khoa/tai", "doan"], ["/phieu_kham/kham_toan_than", "doan"],
  ]);
  assert.equal(output.phieu_kham.loi_dan, null);
  assert.deepEqual(output.phieu_kham.chan_doan, []);
});

test("không có văn mẫu hoặc không có lời bác sĩ thì không điền doan", () => {
  const transcript = input("bac_si", "Khám họng: amidan sưng đỏ.");
  assert.equal(mockClinicalExtraction(transcript).nguon_ai, undefined);
  const benhNhan = input("benh_nhan", "Tôi đau họng.");
  assert.equal(mockClinicalExtraction(benhNhan, vanMau).nguon_ai, undefined);
});

test("validator: ô doan không cần trích dẫn, ô nghe thiếu trích dẫn vẫn bị chặn", () => {
  const transcript = input();
  const output = hongNghe(transcript);
  output.phieu_kham.kham_chuyen_khoa.tai = "Tai: ống tai sạch, màng nhĩ nguyên vẹn";
  assert.throws(() => validateClinicalExtraction(output, transcript), "chưa gắn doan thì phải có trích dẫn");
  output.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "doan" }];
  assert.equal(validateClinicalExtraction(output, transcript, { vanMau }).phieu_kham.kham_chuyen_khoa.tai, "Tai: ống tai sạch, màng nhĩ nguyên vẹn");
  // gắn "nghe" không miễn trích dẫn
  const nghe = hongNghe(transcript);
  nghe.phieu_kham.kham_chuyen_khoa.tai = "Tai: ống tai sạch, màng nhĩ nguyên vẹn";
  nghe.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "nghe" }];
  assert.throws(() => validateClinicalExtraction(nghe, transcript));
});

test("validator: doan bị chặn ở ô ngoài danh sách, ô lời nói, câu ngoài văn mẫu, câu giống đơn thuốc", () => {
  const transcript = input();
  const doanTai = (value: string) => {
    const output = hongNghe(transcript);
    output.phieu_kham.kham_chuyen_khoa.tai = value;
    output.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "doan" }];
    return output;
  };
  assert.throws(() => validateClinicalExtraction(doanTai("Tai: màng nhĩ thủng 3 mm"), transcript, { vanMau }), "câu không có trong văn mẫu");
  assert.throws(() => validateClinicalExtraction(doanTai("Uống amoxicillin 500mg"), transcript, { vanMau }));
  const chanDoan = hongNghe(transcript);
  chanDoan.phieu_kham.loi_dan = "Giữ ấm cổ";
  chanDoan.nguon_ai = [{ field_path: "/phieu_kham/loi_dan", nguon: "doan" }];
  // Lời dặn không được doan: ô bị bỏ về null (không giữ chữ đoán), phần còn lại của lượt vẫn dùng
  const boLoiDan = validateClinicalExtraction(chanDoan, transcript, { vanMau });
  assert.equal(boLoiDan.phieu_kham.loi_dan, null, "lời dặn không được doan");
  assert.equal(boLoiDan.nguon_ai, undefined);
  const dxs = hongNghe(transcript);
  dxs.phieu_kham.chan_doan = [{ giai_doan: "ban_dau", mo_ta: "Viêm họng", muc_do_khang_dinh: null, vai_tro: "chinh" }];
  dxs.nguon_ai = [{ field_path: "/phieu_kham/chan_doan/0", nguon: "doan" }];
  assert.throws(() => validateClinicalExtraction(dxs, transcript));
  const trungBangChung = doanTai("Tai: ống tai sạch, màng nhĩ nguyên vẹn");
  trungBangChung.bang_chung.push({ field_path: "/phieu_kham/kham_chuyen_khoa/tai", segment_ids: ["seg-1"], trich_doan: "họng đỏ", vai_tro: "bac_si" });
  assert.throws(() => validateClinicalExtraction(trungBangChung, transcript, { vanMau }), "một ô không vừa nghe vừa đoán");
});

test("extractClinical lưu cờ doan trong lượt chạy và đọc lại được", async t => {
  const directory = temp(t);
  const transcript = input("bac_si", "Khám họng: amidan sưng đỏ.");
  const run = await extractClinical("ticket", { directory, approvedTranscript: () => transcript, vanMau, noCache: true });
  assert.ok(run.draft.nguon_ai?.some(item => item.field_path === "/phieu_kham/kham_chuyen_khoa/tai" && item.nguon === "doan"));
  assert.deepEqual(loadClinicalRun(run.run_id, directory).draft.nguon_ai, run.draft.nguon_ai);
});

// ---- Nối Gemini (CLINICAL_LLM_PROVIDER=gemini): chỉ dùng call giả, không gọi mạng ----
function gemini(t: { after: (fn: () => void) => void }, extra: Partial<Parameters<typeof extractClinical>[1]> = {}) {
  const directory = temp(t);
  const before = process.env.CLINICAL_LLM_PROVIDER;
  process.env.CLINICAL_LLM_PROVIDER = "gemini";
  t.after(() => { if (before === undefined) delete process.env.CLINICAL_LLM_PROVIDER; else process.env.CLINICAL_LLM_PROVIDER = before; });
  return { directory, model: "gemini-test", noCache: true, deidentification: deid(true), ...extra };
}

test("Gemini: JSON hợp lệ qua validator thì dùng, ghi provider/model thật", async t => {
  const transcript = input();
  let request: { system: string; user: string } | undefined;
  const call = async (r: { system: string; user: string }) => { request = r; return JSON.stringify(valid(transcript)); };
  const result = await extractClinical("t", { ...gemini(t), call, approvedTranscript: () => transcript });
  assert.equal(result.provider, "gemini");
  assert.equal(result.model, "gemini-test");
  assert.equal(result.fallback, undefined);
  assert.equal(result.draft.phieu_kham.kham_chuyen_khoa.hong, "họng đỏ");
  assert.ok(request!.user.includes("seg-1") && request!.system.includes("nguon_ai"));
});

test("Gemini: JSON sai hoặc không qua validator thì thử lại 1 lần rồi quay về bộ quy tắc", async t => {
  const transcript = input();
  for (const bad of ["không phải JSON", JSON.stringify({ ...valid(transcript), phieu_kham: { ...valid(transcript).phieu_kham, ly_do_kham: "Bịa" } })]) {
    let calls = 0;
    const options = gemini(t);
    const result = await extractClinical("t", { ...options, call: async () => { calls++; return bad; }, approvedTranscript: () => transcript });
    assert.equal(calls, 2);
    assert.equal(result.provider, "mock");
    assert.equal(result.model, "clinical-rules-2");
    assert.equal(result.fallback?.tu, "gemini");
    assert.equal(result.fallback?.ly_do, "ket_qua_khong_dat_kiem_tra");
    assert.ok(result.fallback?.chi_tiet && result.fallback.chi_tiet.length < 300 && !result.fallback.chi_tiet.includes("Bịa"));
    assert.equal(loadClinicalRun(result.run_id, options.directory).fallback?.tu, "gemini");
  }
});

test("Gemini: lỗi mạng lần đầu, lần hai hợp lệ thì dùng kết quả Gemini; lỗi cả hai thì fallback", async t => {
  const transcript = input();
  let n = 0;
  const ok = await extractClinical("t", { ...gemini(t), approvedTranscript: () => transcript, call: async () => { if (n++ === 0) throw new Error("mạng"); return JSON.stringify(valid(transcript)); } });
  assert.equal(ok.provider, "gemini");
  const bad = await extractClinical("t", { ...gemini(t), approvedTranscript: () => transcript, call: async () => { throw new Error("mạng"); } });
  assert.equal(bad.provider, "mock");
  assert.equal(bad.fallback?.ly_do, "loi_goi_ai");
});

test("Gemini: chưa đồng ý hoặc chưa qua chốt chặn PII thì không gọi call, dùng quy tắc", async t => {
  const transcript = input(); let calls = 0;
  const call = async () => { calls++; return "{}"; };
  const noConsent = await extractClinical("t", { ...gemini(t, { deidentification: deid(false) }), call, approvedTranscript: () => transcript });
  assert.equal(noConsent.provider, "mock");
  assert.equal(noConsent.fallback?.ly_do, "chua_du_dieu_kien_gui_ai");
  const noGate = await extractClinical("t", { ...gemini(t, { deidentification: undefined }), call, approvedTranscript: () => transcript });
  assert.equal(noGate.provider, "mock");
  assert.equal(calls, 0);
  await assert.rejects(extractClinical("t", { ...gemini(t), call, approvedTranscript: () => input("bac_si", "Hợp đồng khám sức khỏe.") }), /cấp 3/i);
  assert.equal(calls, 0);
});

test("Gemini: ô doan đi qua validator như bộ quy tắc", async t => {
  const transcript = input();
  const make = (tai: string) => {
    const output = hongNghe(transcript);
    output.phieu_kham.kham_chuyen_khoa.tai = tai;
    output.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "doan" }];
    return JSON.stringify(output);
  };
  const base = { ...gemini(t), vanMau, approvedTranscript: () => transcript };
  const ok = await extractClinical("t", { ...base, call: async () => make("Tai: ống tai sạch, màng nhĩ nguyên vẹn") });
  assert.equal(ok.provider, "gemini");
  assert.equal(ok.draft.phieu_kham.kham_chuyen_khoa.tai, "Tai: ống tai sạch, màng nhĩ nguyên vẹn");
  const bad = await extractClinical("t", { ...base, call: async () => make("Tai: viêm tai giữa cấp") });
  assert.equal(bad.provider, "mock");
  assert.equal(bad.fallback?.ly_do, "ket_qua_khong_dat_kiem_tra");
});

test("Gemini: input_digest khác giữa quy tắc và Gemini, và kết quả fallback không vào cache", async t => {
  const transcript = input();
  const base = { ...gemini(t), noCache: false, approvedTranscript: () => transcript };
  const rules = await extractClinical("t", { ...base, provider: "mock", directory: temp(t) });
  const viaGemini = await extractClinical("t", { ...base, directory: temp(t), call: async () => JSON.stringify(valid(transcript)) });
  assert.notEqual(rules.input_digest, viaGemini.input_digest);
  const failing = await extractClinical("t", { ...base, call: async () => "x" });
  assert.equal(failing.provider, "mock");
  const again = await extractClinical("t", { ...base, call: async () => JSON.stringify(valid(transcript)) });
  assert.equal(again.provider, "gemini");
});

test("Gemini: schema_version do máy chủ đặt, model trả 1.0.0 hoặc v1.0.0 vẫn dùng được", async t => {
  const transcript = input();
  for (const version of ["1.0.0", "v1.0.0"]) {
    const out = { ...valid(transcript), schema_version: version };
    const result = await extractClinical("t", { ...gemini(t), approvedTranscript: () => transcript, call: async () => JSON.stringify(out) });
    assert.equal(result.provider, "gemini");
    assert.equal(result.draft.schema_version, "1.1.0");
  }
});

test("doan bị bỏ (không fail lượt) khi lời nói đã nhắc bộ phận đó: họng, dây thanh, amidan, tai, mũi, vòm", () => {
  const casos: [string, string, string][] = [
    ["Khám họng thấy họng đỏ nhẹ, dây thanh hai bên phù nề nhẹ.", "hong", "Họng: 2 amidan không có mủ, thành sau họng sạch"],
    ["Dây thanh hai bên nề.", "hong", "Họng: 2 amidan không có mủ, thành sau họng sạch"],
    ["Amidan quá phát.", "hong", "Họng: 2 amidan không có mủ, thành sau họng sạch"],
    ["Màng nhĩ phải sung huyết.", "tai", "Tai: ống tai sạch, màng nhĩ nguyên vẹn"],
    ["Cuốn mũi nề.", "mui", "Mũi: niêm mạc hồng, khe mũi sạch."],
  ];
  for (const [text, o, cau] of casos) {
    const transcript = input("bac_si", text);
    const output = blank();
    (output.phieu_kham.kham_chuyen_khoa as unknown as Record<string, unknown>)[o] = cau;
    output.nguon_ai = [{ field_path: `/phieu_kham/kham_chuyen_khoa/${o}`, nguon: "doan" }];
    const ket = validateClinicalExtraction(output, transcript, { vanMau });
    assert.equal((ket.phieu_kham.kham_chuyen_khoa as unknown as Record<string, unknown>)[o], null, text);
    assert.equal(ket.nguon_ai, undefined);
  }
  // "tai mũi họng" (tên chuyên khoa/dịch vụ) không chặn cả ba ô
  const transcript = input("bac_si", "Cho nội soi tai mũi họng.");
  const output = blank();
  output.phieu_kham.kham_chuyen_khoa.tai = "Tai: ống tai sạch, màng nhĩ nguyên vẹn";
  output.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "doan" }];
  assert.equal(validateClinicalExtraction(output, transcript, { vanMau }).phieu_kham.kham_chuyen_khoa.tai, "Tai: ống tai sạch, màng nhĩ nguyên vẹn");
});

test("bộ quy tắc: câu khám họng/dây thanh điền ô họng, tai/mũi vẫn doan, họng không bị đè câu bình thường", () => {
  const transcript = input("bac_si", "Khám họng thấy họng đỏ nhẹ, dây thanh hai bên phù nề nhẹ, khép kín.");
  const hong = { ma: "hbt", o: "kham_chuyen_khoa", noi_dung: "Họng: amidan không to, thành sau sạch." };
  const vm = [...vanMau, hong] as typeof vanMau;
  const output = validateClinicalExtraction(mockClinicalExtraction(transcript, vm), transcript, { vanMau: vm });
  assert.equal(output.phieu_kham.kham_chuyen_khoa.hong, transcript.segments[0].text);
  assert.ok(!output.nguon_ai?.some(item => item.field_path.endsWith("/hong")));
  assert.equal(output.phieu_kham.kham_chuyen_khoa.tai, "Tai: ống tai sạch, màng nhĩ nguyên vẹn");
});

test("văn mẫu gộp Mũi + Vòm được tách: ô mũi chỉ có phần mũi, ô vòm có phần vòm", () => {
  const vm = [{ ma: "mbt", o: "kham_chuyen_khoa", noi_dung: "Mũi: cuốn bình thường, sàn và khe mũi sạch. Vòm: nhẵn, sạch" }] as typeof vanMau;
  const transcript = input("bac_si", "Tỉnh táo.");
  const output = validateClinicalExtraction(mockClinicalExtraction(transcript, vm), transcript, { vanMau: vm });
  assert.equal(output.phieu_kham.kham_chuyen_khoa.mui, "Mũi: cuốn bình thường, sàn và khe mũi sạch");
  assert.equal(output.phieu_kham.kham_chuyen_khoa.vom, "Vòm: nhẵn, sạch");
  // Gemini trả nguyên câu gộp cho ô mũi thì không khớp phần mũi đã tách: bị chặn
  const gop = blank();
  gop.phieu_kham.kham_chuyen_khoa.mui = "Mũi: cuốn bình thường, sàn và khe mũi sạch. Vòm: nhẵn, sạch";
  gop.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/mui", nguon: "doan" }];
  assert.throws(() => validateClinicalExtraction(gop, transcript, { vanMau: vm }));
});

test("Gemini: tinh_trang_ra_vien tự điền không có bằng chứng bị đặt về null, không làm hỏng lượt", async t => {
  const transcript = input();
  const out = valid(transcript);
  (out.phieu_kham as unknown as Record<string, unknown>).tinh_trang_ra_vien = "khoi";
  const result = await extractClinical("t", { ...gemini(t), approvedTranscript: () => transcript, call: async () => JSON.stringify(out) });
  assert.equal(result.provider, "gemini");
  assert.equal(result.draft.phieu_kham.tinh_trang_ra_vien, null);
});

test("AI soạn đơn: bác sĩ nói kê thuốc thì bộ quy tắc tách dòng, qua validator, không có mã thuốc", () => {
  const transcript = input("bac_si", "Cho para 500 1 viên 3 lần sau ăn 5 ngày.");
  const out = validateClinicalExtraction(mockClinicalExtraction(transcript), transcript);
  assert.deepEqual(out.don_thuoc?.items, [{ ten_thuoc: "para 500", cach_dung: "1 viên 3 lần sau ăn 5 ngày" }]);
  assert.ok(out.bang_chung.some(b => b.field_path === "/don_thuoc/items/0" && b.vai_tro === "bac_si"));
  assert.equal(out.tom_tat, null);
  assert.ok(!("ma" in out.don_thuoc!.items[0]));
});

test("AI soạn đơn: câu không phải kê thuốc (dặn uống nước, không có mốc liều) không thành dòng thuốc", () => {
  for (const text of ["Uống nhiều nước ấm.", "Cho uống nước muối loãng.", "Cho bệnh nhân làm nội soi."]) {
    assert.equal(mockClinicalExtraction(input("bac_si", text)).don_thuoc, undefined, text);
  }
});

test("AI soạn đơn: bệnh nhân kể đang uống thuốc thì không thành đơn mới, và validator từ chối nếu nhét vào don_thuoc", () => {
  const transcript = input("benh_nhan", "Tôi đang uống para 500 1 viên 3 lần mỗi ngày.");
  assert.equal(mockClinicalExtraction(transcript).don_thuoc, undefined);
  const output = blank();
  output.don_thuoc = { items: [{ ten_thuoc: "para 500", cach_dung: "1 viên 3 lần" }] };
  output.bang_chung = [{ field_path: "/don_thuoc/items/0", segment_ids: ["seg-1"], trich_doan: "para 500 1 viên 3 lần", vai_tro: "benh_nhan" }];
  assert.throws(() => validateClinicalExtraction(output, transcript));
});

test("AI soạn đơn: validator loại dòng thuốc có số liều bịa, thiếu bằng chứng hoặc chữ không có trong lời bác sĩ", () => {
  const transcript = input("bac_si", "Cho para 500 1 viên 3 lần sau ăn 5 ngày.");
  const make = (item: { ten_thuoc: string; cach_dung: string | null }, quote = "para 500 1 viên 3 lần sau ăn 5 ngày") => {
    const output = blank();
    output.don_thuoc = { items: [item] };
    output.bang_chung = [{ field_path: "/don_thuoc/items/0", segment_ids: ["seg-1"], trich_doan: quote, vai_tro: "bac_si" }];
    return output;
  };
  assert.doesNotThrow(() => validateClinicalExtraction(make({ ten_thuoc: "para 500", cach_dung: "1 viên 3 lần sau ăn 5 ngày" }), transcript));
  assert.throws(() => validateClinicalExtraction(make({ ten_thuoc: "para 500", cach_dung: "1 viên 4 lần sau ăn 5 ngày" }), transcript));
  assert.throws(() => validateClinicalExtraction(make({ ten_thuoc: "para 500", cach_dung: "1 viên 3 lần sau ăn 7 ngày" }), transcript));
  assert.throws(() => validateClinicalExtraction(make({ ten_thuoc: "amoxicillin", cach_dung: "1 viên 3 lần" }), transcript));
  const khongBangChung = make({ ten_thuoc: "para 500", cach_dung: null });
  khongBangChung.bang_chung = [];
  assert.throws(() => validateClinicalExtraction(khongBangChung, transcript));
});

// ---- Sửa sau review: chặn doan, không văn mẫu thì không đoán, G1/G2/G3, câu không phải thuốc, câu hỏi thuốc ----
const VAN_MAU_RONG = [...VAN_MAU_GIA, { ma: "kkbt", o: "kham_khac", noi_dung: "Phổi thông khí rõ, không ran, tim đều" }] as unknown as typeof vanMau;

test("doan bị bỏ khi lời nói nhắc bộ phận bất thường bằng từ khác: nhĩ, VA, amiđan, xoang/khe giữa", () => {
  const tai = "Tai: ống tai sạch, màng nhĩ nguyên vẹn", mui = "Mũi: niêm mạc hồng, khe mũi sạch.", hong = "Họng: amidan không to, thành sau sạch.";
  const vm = [...VAN_MAU_RONG, { ma: "vbt", o: "kham_chuyen_khoa", noi_dung: "Vòm: nhẵn, sạch" }] as unknown as typeof vanMau;
  const thu = (text: string, o: "tai" | "mui" | "vom" | "hong", cau: string) => {
    const transcript = input("bac_si", text);
    const output = blank();
    output.phieu_kham.kham_chuyen_khoa[o] = cau;
    output.nguon_ai = [{ field_path: `/phieu_kham/kham_chuyen_khoa/${o}`, nguon: "doan" }];
    return validateClinicalExtraction(output, transcript, { vanMau: vm }).phieu_kham.kham_chuyen_khoa[o];
  };
  assert.equal(thu("Nhĩ phải thủng, chảy mủ.", "tai", tai), null);
  assert.equal(thu("VA quá phát độ 3.", "vom", "Vòm: nhẵn, sạch"), null);
  assert.equal(thu("Amiđan sưng to.", "hong", hong), null);
  assert.equal(thu("Amydan sưng to.", "hong", hong), null);
  assert.equal(thu("Xoang hàm đau, dịch mủ khe giữa.", "mui", mui), null);
  assert.equal(thu("Polyp mũi hai bên.", "mui", mui), null);
  assert.equal(thu("Lưỡi gà phù nề.", "hong", hong), null);
  // "tái khám" không bị nhầm với "tai"
  assert.equal(thu("Hẹn tái khám sau một tuần.", "tai", tai), tai);
});

test("doan: mo_ta khám có nội dung mà không nêu tên bộ phận thì chặn cả bốn ô chuyên khoa", () => {
  const transcript = input("bac_si", "Khám: đỏ, có mủ.");
  const output = blank();
  output.phieu_kham.kham_chuyen_khoa.mo_ta = "Khám: đỏ, có mủ.";
  output.bang_chung = [{ field_path: "/phieu_kham/kham_chuyen_khoa/mo_ta", segment_ids: ["seg-1"], trich_doan: "Khám: đỏ, có mủ.", vai_tro: "bac_si" }];
  output.phieu_kham.kham_chuyen_khoa.tai = "Tai: ống tai sạch, màng nhĩ nguyên vẹn";
  output.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "doan" }];
  assert.equal(validateClinicalExtraction(output, transcript, { vanMau: VAN_MAU_RONG }).phieu_kham.kham_chuyen_khoa.tai, null);
  const mock = mockClinicalExtraction(transcript, VAN_MAU_RONG);
  assert.equal(mock.phieu_kham.kham_chuyen_khoa.tai, null);
  assert.equal(mock.phieu_kham.kham_chuyen_khoa.mui, null);
});

test("doan: lời nói có dấu hiệu toàn thân thì không đoán 'không sốt', cả mock lẫn validator", () => {
  const vm = [{ ma: "ttbt", o: "kham_toan_than", noi_dung: "Tỉnh, tiếp xúc tốt, không sốt." }] as unknown as typeof vanMau;
  for (const text of ["Sốt 39 độ, li bì.", "Mạch 120, huyết áp 90/60.", "Bé lơ mơ, khó thở.", "SpO2 90%.", "Nhịp thở nhanh."]) {
    const transcript = input("bac_si", text);
    assert.equal(mockClinicalExtraction(transcript, vm).phieu_kham.kham_toan_than, null, text);
    const output = blank();
    output.phieu_kham.kham_toan_than = "Tỉnh, tiếp xúc tốt, không sốt.";
    output.nguon_ai = [{ field_path: "/phieu_kham/kham_toan_than", nguon: "doan" }];
    assert.equal(validateClinicalExtraction(output, transcript, { vanMau: vm }).phieu_kham.kham_toan_than, null, text);
  }
  const t = input("bac_si", "Khám họng: amidan sưng đỏ.");
  assert.equal(mockClinicalExtraction(t, vm).phieu_kham.kham_toan_than, "Tỉnh, tiếp xúc tốt, không sốt.");
});

test("doan: ô kham_khac bị chặn khi lời nói nhắc phổi, ran, tim, bụng", () => {
  const vm = [{ ma: "kkbt", o: "kham_khac", noi_dung: "Phổi thông khí rõ, không ran, tim đều" }] as unknown as typeof vanMau;
  for (const text of ["Phổi có ran ẩm.", "Tim có tiếng thổi.", "Bụng chướng."]) {
    const transcript = input("bac_si", text);
    assert.equal(mockClinicalExtraction(transcript, vm).phieu_kham.kham_khac, null, text);
    const output = blank();
    output.phieu_kham.kham_khac = "Phổi thông khí rõ, không ran, tim đều";
    output.nguon_ai = [{ field_path: "/phieu_kham/kham_khac", nguon: "doan" }];
    assert.equal(validateClinicalExtraction(output, transcript, { vanMau: vm }).phieu_kham.kham_khac, null, text);
  }
  assert.equal(mockClinicalExtraction(input("bac_si", "Khám họng: đỏ."), vm).phieu_kham.kham_khac, "Phổi thông khí rõ, không ran, tim đều");
});

test("không có văn mẫu (undefined hoặc rỗng) thì mọi doan bị bỏ, không fail lượt; prompt không nhắc doan", async () => {
  const transcript = input("bac_si", "Khám họng: amidan sưng đỏ.");
  for (const vm of [undefined, []]) {
    const output = blank();
    output.phieu_kham.kham_chuyen_khoa.tai = "Tai: ống tai sạch, màng nhĩ nguyên vẹn";
    output.phieu_kham.kham_toan_than = "Tỉnh, tiếp xúc tốt";
    output.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/tai", nguon: "doan" }, { field_path: "/phieu_kham/kham_toan_than", nguon: "doan" }];
    const ket = validateClinicalExtraction(output, transcript, { vanMau: vm as never });
    assert.equal(ket.phieu_kham.kham_chuyen_khoa.tai, null);
    assert.equal(ket.phieu_kham.kham_toan_than, null);
    assert.equal(ket.nguon_ai, undefined);
  }
  let system = "";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "doan-"));
  const before = process.env.CLINICAL_LLM_PROVIDER;
  process.env.CLINICAL_LLM_PROVIDER = "gemini";
  try {
    await extractClinical("t", { directory: dir, model: "gemini-test", noCache: true, deidentification: deid(true), approvedTranscript: () => transcript, call: async r => { system = r.system; return JSON.stringify(valid(transcript)); } });
  } finally { if (before === undefined) delete process.env.CLINICAL_LLM_PROVIDER; else process.env.CLINICAL_LLM_PROVIDER = before; fs.rmSync(dir, { recursive: true, force: true }); }
  assert.ok(system.includes("nguon_ai"));
  assert.ok(!system.includes('"doan"'), "không có văn mẫu thì prompt không được dạy model đoán");
});

function hoiThoai(...turns: [Transcript["segments"][number]["vai_tro"], string][]): Transcript {
  const base = input();
  base.segments = turns.map(([vai_tro, text], i) => ({ ...base.segments[0], id: `seg-${i + 1}`, sequence: i + 1, vai_tro, nguon_vai_tro: vai_tro === "chua_ro" ? "chua_ro" : "bac_si_gan", text }));
  return base;
}

test("G1: cờ co_thuoc_dang_dung không có bằng chứng riêng vẫn được nhận khi danh sách thuoc_dang_dung có bằng chứng", () => {
  const transcript = hoiThoai(["benh_nhan", "Em đang uống vitamin C."], ["bac_si", "Kê paracetamol 500 1 viên 3 lần sau ăn 5 ngày. Alpha choay ngậm 2 viên 2 lần."]);
  const output = blank();
  output.phieu_kham.co_thuoc_dang_dung = true;
  output.phieu_kham.thuoc_dang_dung = [{ ten: "vitamin C", ham_luong: null, cach_dung: null, trang_thai: "dang_dung" }];
  output.don_thuoc = { items: [{ ten_thuoc: "paracetamol 500", cach_dung: "1 viên 3 lần sau ăn 5 ngày" }, { ten_thuoc: "Alpha choay", cach_dung: "ngậm 2 viên 2 lần" }] };
  output.bang_chung = [
    { field_path: "/phieu_kham/thuoc_dang_dung", segment_ids: ["seg-1"], trich_doan: "đang uống vitamin C", vai_tro: "benh_nhan" },
    { field_path: "/don_thuoc/items/0", segment_ids: ["seg-2"], trich_doan: "paracetamol 500 1 viên 3 lần sau ăn 5 ngày", vai_tro: "bac_si" },
    { field_path: "/don_thuoc/items/1", segment_ids: ["seg-2"], trich_doan: "Alpha choay ngậm 2 viên 2 lần", vai_tro: "bac_si" },
  ];
  assert.equal(validateClinicalExtraction(output, transcript).phieu_kham.co_thuoc_dang_dung, true);
  // Không nới cho ô khác: cờ co_pttt = true không có bằng chứng vẫn bị loại
  const khac = blank();
  khac.phieu_kham.co_pttt = true;
  assert.throws(() => validateClinicalExtraction(khac, transcript));
  // Cờ true mà danh sách không có bằng chứng vẫn bị loại
  const khongBc = structuredClone(output);
  khongBc.bang_chung = khongBc.bang_chung.slice(1);
  assert.throws(() => validateClinicalExtraction(khongBc, transcript));
});

test("Gemini rơi dấu: chữ khớp trích dẫn khi bỏ dấu thì lấy lại đúng chữ có dấu; khác chữ vẫn bị loại", () => {
  const transcript = hoiThoai(["bac_si", "Chẩn đoán viêm thanh quản cấp."]);
  const output = blank();
  output.phieu_kham.chan_doan = [{ giai_doan: "ban_dau", mo_ta: "viem thanh quan cap", muc_do_khang_dinh: "xac_dinh", vai_tro: "chinh" }] as typeof output.phieu_kham.chan_doan;
  output.bang_chung = [{ field_path: "/phieu_kham/chan_doan", segment_ids: ["seg-1"], trich_doan: "viêm thanh quản cấp", vai_tro: "bac_si" }];
  assert.equal(validateClinicalExtraction(output, transcript).phieu_kham.chan_doan[0].mo_ta, "viêm thanh quản cấp");
  const khac = structuredClone(output);
  khac.phieu_kham.chan_doan[0].mo_ta = "viem hong cap";
  assert.throws(() => validateClinicalExtraction(khac, transcript));
});

test("chi_dinh.de_cap = co_chi_dinh không có bằng chứng riêng vẫn nhận khi dòng chỉ định có bằng chứng; không có dòng thì loại", () => {
  const transcript = hoiThoai(["bac_si", "Cho nội soi thanh quản."]);
  const output = blank();
  output.chi_dinh.de_cap = "co_chi_dinh";
  output.chi_dinh.items = [{ ten_dich_vu: "nội soi thanh quản", so_luong: null, ghi_chu: null, vi_tri: null, ben: null, ly_do_chi_dinh: null, muc_do_khan: null, hanh_dong: "de_nghi_moi" }] as typeof output.chi_dinh.items;
  output.bang_chung = [{ field_path: "/chi_dinh/items/0/ten_dich_vu", segment_ids: ["seg-1"], trich_doan: "nội soi thanh quản", vai_tro: "bac_si" }];
  assert.equal(validateClinicalExtraction(output, transcript).chi_dinh.de_cap, "co_chi_dinh");
  const rong = blank();
  rong.chi_dinh.de_cap = "co_chi_dinh";
  assert.throws(() => validateClinicalExtraction(rong, transcript));
});

test("Trường mã của dòng chẩn đoán dùng bằng chứng của chính dòng; chữ tự do vẫn cần trích dẫn riêng", () => {
  const transcript = hoiThoai(["bac_si", "Chẩn đoán viêm thanh quản cấp."]);
  const output = blank();
  output.phieu_kham.chan_doan = [{ giai_doan: "ban_dau", mo_ta: "viêm thanh quản cấp", muc_do_khang_dinh: "xac_dinh", vai_tro: "chinh" }] as typeof output.phieu_kham.chan_doan;
  output.bang_chung = [{ field_path: "/phieu_kham/chan_doan/0/mo_ta", segment_ids: ["seg-1"], trich_doan: "viêm thanh quản cấp", vai_tro: "bac_si" }];
  assert.equal(validateClinicalExtraction(output, transcript).phieu_kham.chan_doan[0].giai_doan, "ban_dau");
});

test("Gemini gắn cờ doan cho ô không được đoán: bỏ ô đó về null, lượt vẫn dùng được", () => {
  const transcript = input();
  const output = valid(transcript);
  (output.phieu_kham as Record<string, unknown>).tinh_trang_ra_vien = "khoi";
  output.nguon_ai = [{ field_path: "/phieu_kham/tinh_trang_ra_vien", nguon: "doan" }];
  const out = validateClinicalExtraction(output, transcript);
  assert.equal(out.phieu_kham.tinh_trang_ra_vien, null);
  assert.equal(out.nguon_ai, undefined);
  assert.equal(out.phieu_kham.kham_chuyen_khoa.hong, "họng đỏ");
});

test("G2: mock tách cả hai câu thuốc của bác sĩ; G3: ghi thuoc_dang_dung từ lời bệnh nhân 'đang uống'", () => {
  const transcript = hoiThoai(["benh_nhan", "Em đang uống vitamin C."], ["bac_si", "Kê paracetamol 500 1 viên 3 lần sau ăn 5 ngày. Alpha choay ngậm 2 viên 2 lần."]);
  const out = validateClinicalExtraction(mockClinicalExtraction(transcript), transcript);
  assert.deepEqual(out.don_thuoc?.items.map(i => i.ten_thuoc), ["paracetamol 500", "Alpha choay"]);
  assert.equal(out.phieu_kham.co_thuoc_dang_dung, true);
  assert.deepEqual(out.phieu_kham.thuoc_dang_dung.map(t => t.ten), ["vitamin C"]);
});

test("câu không phải thuốc (tái khám, nghỉ, nội soi, xét nghiệm...) không thành dòng thuốc; tái khám vẫn tới luật hẹn", () => {
  for (const text of ["Cho nghỉ ngơi 3 ngày.", "Cho nội soi lại sáng mai.", "Cho làm xét nghiệm máu 1 lần.", "Cho chụp CT sau 2 ngày.", "Cho về theo dõi 3 ngày."]) {
    assert.equal(mockClinicalExtraction(input("bac_si", text)).don_thuoc, undefined, text);
  }
  const out = mockClinicalExtraction(input("bac_si", "Cho tái khám sau 7 ngày."));
  assert.equal(out.don_thuoc, undefined);
  assert.equal(out.phieu_kham.hen_tai_kham.co_hen, true);
  const nhieu = mockClinicalExtraction(input("bac_si", "Kê para 500 1 viên 3 lần 5 ngày. Nghỉ ngơi 3 ngày. Tái khám sau 7 ngày."));
  assert.deepEqual(nhieu.don_thuoc?.items.map(i => i.ten_thuoc), ["para 500"]);
  assert.equal(nhieu.phieu_kham.hen_tai_kham.co_hen, true);
});

test("câu hỏi hoặc nhắc thuốc đang dùng của bác sĩ không thành dòng đơn mới (mock và validator)", () => {
  const hoi = input("bac_si", "Em đang uống para 500 1 viên 3 lần phải không?");
  assert.equal(mockClinicalExtraction(hoi).don_thuoc, undefined);
  for (const text of ["Em đang uống para 500 1 viên 3 lần phải không?", "Đang dùng para 500 1 viên 3 lần đúng không", "Para 500 1 viên 3 lần có đúng không?"]) {
    const transcript = input("bac_si", text);
    const output = blank();
    output.don_thuoc = { items: [{ ten_thuoc: "para 500", cach_dung: "1 viên 3 lần" }] };
    output.bang_chung = [{ field_path: "/don_thuoc/items/0", segment_ids: ["seg-1"], trich_doan: text, vai_tro: "bac_si" }];
    const ket = validateClinicalExtraction(output, transcript);
    assert.equal(ket.don_thuoc, undefined, text);
  }
});

const DOAN_GEMINI = "Bệnh nhân khàn tiếng 2 tuần, không sốt. Khám họng thấy họng đỏ nhẹ, dây thanh hai bên phù nề nhẹ, khép kín. Chẩn đoán viêm thanh quản cấp. Cho nội soi tai mũi họng. Kê paracetamol 500 1 viên 3 lần sau ăn 5 ngày.";

test("tom_tat chép cả câu kê đơn: bỏ ô tóm tắt, không loại cả lượt, các ô khác còn đủ", () => {
  const transcript = input("bac_si", DOAN_GEMINI);
  const out = blank();
  const bc = (field_path: string, trich_doan: string) => out.bang_chung.push({ field_path, segment_ids: ["seg-1"], trich_doan, vai_tro: "bac_si" });
  out.tom_tat = DOAN_GEMINI; bc("/tom_tat", DOAN_GEMINI);
  out.phieu_kham.kham_chuyen_khoa.hong = "họng đỏ nhẹ"; bc("/phieu_kham/kham_chuyen_khoa/hong", "họng đỏ nhẹ");
  out.phieu_kham.chan_doan.push({ giai_doan: "chua_ro", mo_ta: "viêm thanh quản cấp", muc_do_khang_dinh: null, vai_tro: "chua_ro" } as never);
  bc("/phieu_kham/chan_doan/0", "Chẩn đoán viêm thanh quản cấp.");
  out.chi_dinh.items.push({ ten_dich_vu: "nội soi tai mũi họng", so_luong: null, ghi_chu: null, vi_tri: null, ben: null, ly_do_chi_dinh: null, muc_do_khan: null, hanh_dong: "de_nghi_moi" });
  out.chi_dinh.de_cap = "co_chi_dinh";
  bc("/chi_dinh/items/0", "Cho nội soi tai mũi họng."); bc("/chi_dinh/de_cap", "Cho nội soi tai mũi họng.");
  out.don_thuoc = { items: [{ ten_thuoc: "paracetamol 500", cach_dung: "1 viên 3 lần sau ăn 5 ngày" }] };
  bc("/don_thuoc/items/0", "paracetamol 500 1 viên 3 lần sau ăn 5 ngày");
  const ket = validateClinicalExtraction(out, transcript);
  assert.equal(ket.tom_tat, null);
  assert.ok(!ket.bang_chung.some(b => b.field_path === "/tom_tat"));
  assert.equal(ket.phieu_kham.kham_chuyen_khoa.hong, "họng đỏ nhẹ");
  assert.equal(ket.phieu_kham.chan_doan.length, 1);
  assert.equal(ket.chi_dinh.items.length, 1);
  assert.equal(ket.don_thuoc?.items.length, 1);
});

test("bộ quy tắc: 'Cho nội soi...' thành chỉ định, kể cả giữa segment dài; thuốc vẫn thành đơn", () => {
  const out = mockClinicalExtraction(input("bac_si", DOAN_GEMINI));
  assert.equal(out.chi_dinh.items[0]?.ten_dich_vu, "nội soi tai mũi họng");
  assert.ok(out.bang_chung.some(b => b.field_path === "/chi_dinh/items/0"));
  assert.equal(out.don_thuoc?.items.length, 1);
  assert.equal(mockClinicalExtraction(input("bac_si", "Cho uống nhiều nước, nghỉ ngơi.")).chi_dinh.items.length, 0);
});

test("bộ quy tắc: 'Chẩn đoán X' của bác sĩ là chẩn đoán chính ban đầu, chắc chắn; nghi/theo dõi thì nghi ngờ; chẩn đoán sau không phải chính", () => {
  const chanDoan = (text: string) => mockClinicalExtraction(input("bac_si", text)).phieu_kham.chan_doan;
  assert.deepEqual(chanDoan(DOAN_GEMINI).map(item => [item.giai_doan, item.vai_tro, item.muc_do_khang_dinh, item.mo_ta]), [["ban_dau", "chinh", "xac_dinh", "viêm thanh quản cấp"]]);
  assert.equal(chanDoan("Chẩn đoán nghi viêm xoang.")[0].muc_do_khang_dinh, "nghi_ngo");
  assert.equal(chanDoan("Chẩn đoán theo dõi polyp dây thanh.")[0].muc_do_khang_dinh, "nghi_ngo");
  const hai = mockClinicalExtraction({ ...input("bac_si"), segments: ["Chẩn đoán viêm họng cấp.", "Chẩn đoán viêm mũi."].map((text, i) => ({ ...input("bac_si", text).segments[0], id: `seg-${i + 1}`, sequence: i + 1 })) }).phieu_kham.chan_doan;
  assert.deepEqual(hai.map(item => item.vai_tro), ["chinh", "chua_ro"]);
  assert.deepEqual(chanDoan("Chẩn đoán ban đầu viêm họng cấp. Chẩn đoán ra viện viêm tai.").map(item => item.vai_tro), ["chinh", "chinh"]);
});

test("Gemini: cờ doan nhưng ô null thì bỏ cờ; code điền câu bình thường cho ô khám còn trống, họng giữ lời bác sĩ", async t => {
  const text = "Bệnh nhân khàn tiếng 2 tuần, không sốt. Khám họng thấy họng đỏ nhẹ, dây thanh hai bên phù nề nhẹ, khép kín. Chẩn đoán viêm thanh quản cấp. Cho nội soi tai mũi họng. Kê paracetamol 500 1 viên 3 lần sau ăn 5 ngày.";
  const transcript = input("bac_si", text);
  const output = blank();
  output.phieu_kham.kham_chuyen_khoa.hong = "họng đỏ nhẹ, dây thanh hai bên phù nề nhẹ, khép kín";
  output.bang_chung.push({ field_path: "/phieu_kham/kham_chuyen_khoa/hong", segment_ids: ["seg-1"], trich_doan: "họng đỏ nhẹ, dây thanh hai bên phù nề nhẹ, khép kín", vai_tro: "bac_si" });
  const duongDanDoan = ["kham_chuyen_khoa/tai", "kham_chuyen_khoa/mui", "kham_chuyen_khoa/vom", "kham_toan_than", "kham_khac"].map(x => `/phieu_kham/${x}`);
  output.nguon_ai = [{ field_path: "/phieu_kham/kham_chuyen_khoa/hong", nguon: "nghe" }, ...duongDanDoan.map(field_path => ({ field_path, nguon: "doan" as const }))];
  const json = JSON.stringify(output);
  const van = [...vanMau, { ma: "vbt", o: "kham_chuyen_khoa", noi_dung: "Vòm: không u." }, { ma: "kkbt", o: "kham_khac", noi_dung: "Phổi thông khí rõ." }] as unknown as typeof vanMau;
  // Không văn mẫu: lượt Gemini vẫn được nhận, các ô đoán để null, không còn cờ doan
  const khong = await extractClinical("t", { ...gemini(t), approvedTranscript: () => transcript, call: async () => json });
  assert.equal(khong.provider, "gemini");
  assert.equal(khong.draft.phieu_kham.kham_chuyen_khoa.tai, null);
  assert.equal(khong.draft.phieu_kham.kham_toan_than, null);
  assert.ok(!khong.draft.nguon_ai?.some(item => item.nguon === "doan"));
  // Có văn mẫu: code điền, kết quả vẫn qua validator
  const co = await extractClinical("t", { ...gemini(t), vanMau: van, approvedTranscript: () => transcript, call: async () => json });
  assert.equal(co.provider, "gemini");
  const exam = co.draft.phieu_kham.kham_chuyen_khoa;
  assert.equal(exam.hong, "họng đỏ nhẹ, dây thanh hai bên phù nề nhẹ, khép kín");
  assert.equal(exam.tai, "Tai: ống tai sạch, màng nhĩ nguyên vẹn");
  assert.equal(exam.mui, "Mũi: niêm mạc hồng, khe mũi sạch.");
  assert.equal(exam.vom, "Vòm: không u.");
  assert.equal(co.draft.phieu_kham.kham_khac, "Phổi thông khí rõ.");
  // Lời bác sĩ có nhắc "sốt" nên luật chặn hiện có không cho đoán khám toàn thân (cờ doan của Gemini bị bỏ)
  assert.equal(co.draft.phieu_kham.kham_toan_than, null);
  assert.deepEqual(co.draft.nguon_ai?.filter(item => item.nguon === "doan").map(item => item.field_path).sort(), ["/phieu_kham/kham_chuyen_khoa/mui", "/phieu_kham/kham_chuyen_khoa/tai", "/phieu_kham/kham_chuyen_khoa/vom", "/phieu_kham/kham_khac"]);
  validateClinicalExtraction(co.draft, transcript, { vanMau: van });
});
