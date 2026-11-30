import assert from "node:assert/strict";
import { test } from "node:test";
import { ageLabelFromMonths, bmiOf, priorVisitLine, vitalsLine } from "./visit";

const v = { mach: 88, nhiet_do: 37.8, ha_tam_thu: 112, ha_tam_truong: 72, spo2: 99, chieu_cao: 158, can_nang: 52 };

test("vitals_line_and_bmi", () => {
  assert.equal(bmiOf(158, 52), 20.8);
  assert.equal(bmiOf(0, 52), null);
  assert.equal(bmiOf(160, Number.NaN), null);
  assert.equal(vitalsLine(v), "M 88 · T 37,8°C · HA 112/72 · SpO2 99% · BMI 20,8");
  assert.equal(vitalsLine({ ...v, chieu_cao: 0 }), "M 88 · T 37,8°C · HA 112/72 · SpO2 99%");
});

test("age_and_prior_visit_labels", () => {
  assert.equal(ageLabelFromMonths(414), "34 tuổi");
  assert.equal(ageLabelFromMonths(86), "7 tuổi");
  assert.equal(ageLabelFromMonths(8), "8 tháng");
  assert.equal(priorVisitLine("2026-11-21", "Viêm tai giữa"), "Lần khám trước: 21/11/2026 – Viêm tai giữa");
});
