import assert from "node:assert/strict";
import { test } from "node:test";
import { NHOM_PHIEU, PHIEU_KHAM_NGOAI_TRU, tatCaLoaiPhieu } from "./loai-phieu";

test("loai_phieu_has_unique_ids_and_only_outpatient_form_is_ready", () => {
  const all = tatCaLoaiPhieu();
  assert.equal(all.length, 12);
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  assert.ok(all.every((p) => p.ten.trim() !== ""));
  assert.deepEqual(all.filter((p) => p.sanSang).map((p) => p.id), [PHIEU_KHAM_NGOAI_TRU]);
});

test("loai_phieu_outpatient_form_is_first_of_the_menu", () => {
  assert.equal(NHOM_PHIEU[0].phieu[0].id, PHIEU_KHAM_NGOAI_TRU);
  assert.equal(NHOM_PHIEU[0].phieu[0].ten, "Phiếu khám ngoại trú");
  assert.deepEqual(NHOM_PHIEU.map((n) => n.phieu.length), [4, 6, 2]);
});
