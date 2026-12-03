import assert from "node:assert/strict";
import { test } from "node:test";
import { clinicalOnlyResult } from "./scope";
import { buildSystemPrompt } from "@/server/ai/prompt";

test("scope boundary giữ phần thuốc (quy tắc 8 mới) nhưng vẫn bỏ khóa lạ", () => {
  const result = { draft: { phieu_kham: { benh_su: "Đau tai" }, chi_dinh: [], ke_don: [{ ten_thuoc: "Thuốc mẫu" }] }, matches: { ke_don: [], khac: [] }, provider: "mock", duration_ms: 0 };
  assert.deepEqual(clinicalOnlyResult({ ...result, draft: { ...result.draft, bi_mat: [] } } as never).draft, { phieu_kham: { benh_su: "Đau tai" }, chi_dinh: [], ke_don: [{ ten_thuoc: "Thuốc mẫu" }] });
  assert.deepEqual(clinicalOnlyResult(result).matches, { ke_don: [] });
});
test("clinical-only prompt explicitly excludes prescription content from free text", () => {
  const prompt = buildSystemPrompt([{ id: "phieu_kham", title: "Phiếu khám", mode: "single", fields: [] }], {});
  assert.match(prompt, /ngoài phạm vi/i);
  assert.match(prompt, /hướng điều trị.*lời dặn/i);
});
test("matches giữ cả ke_don và don_thuoc, bỏ khóa không thuộc phạm vi", () => {
  const result = { draft: { phieu_kham: {}, chi_dinh: [], don_thuoc: { items: [] } }, matches: { ke_don: [{ ma: "T-1" }], chi_dinh: [], khac: [] }, provider: "mock", duration_ms: 0 };
  const clean = clinicalOnlyResult(result as never);
  assert.ok("don_thuoc" in clean.draft && "ke_don" in clean.matches && !("khac" in clean.matches));
});
