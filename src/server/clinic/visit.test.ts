import assert from "node:assert/strict";
import { test } from "node:test";
import type { EncounterContext } from "@/shared/clinical/api";
import { ClinicHttpError } from "./errors";
import type { ClinicActor, ContextLookup } from "./ports";
import { createTestClinicRepository } from "./testing";
import { loadVisit, type VisitDeps } from "./visit";
import { ClinicalError } from "@/server/clinical/repository";

const actor: ClinicActor = { doctor_id: "BS01", facility_id: "CS01" };
const contexts: ContextLookup = { find: (_a, id) => (id === "LK-000003" ? { appointment_id: id, patient_id: "000125", facility_id: "CS01", doctor_id: "BS01" } : null) };
const ca = {
  ho_ten: "Bệnh Nhân Thử", gioi_tinh: "Nữ", pid: "000125", canh_bao_di_ung: "Penicillin",
  sinh_hieu: { mach: 80, nhiet_do: 37, ha_tam_thu: 120, ha_tam_truong: 80, spo2: 98, nhip_tho: 18, chieu_cao: 160, can_nang: 64 },
};
const fakeContext = { appointmentId: "LK-000003", patientId: "000125", facilityId: "CS01", doctorId: "BS01", data: { ca } } as unknown as EncounterContext;
function deps(extra: Partial<VisitDeps> = {}): VisitDeps {
  return {
    repo: createTestClinicRepository(), now: () => "2026-11-14T03:00:00.000Z", contexts,
    resolveContext: () => fakeContext, ageMonths: () => 414, ...extra,
  };
}

test("visit_bar_comes_from_server_context_and_has_no_record_when_not_opened", () => {
  const v = loadVisit(actor, "LK-000003", deps());
  assert.deepEqual(v.bar, {
    full_name: "Bệnh Nhân Thử", gender: "Nữ", age_label: "34 tuổi", patient_id: "000125", allergy: "Penicillin",
    vitals_line: "M 80 · T 37,0°C · HA 120/80 · SpO2 98% · BMI 25,0",
  });
  assert.equal(v.record, null);
  assert.equal(v.item.appointment.id, "LK-000003");
});

test("visit_without_allergy_has_null_and_existing_record_is_reported", () => {
  const noAllergy = { ...fakeContext, data: { ca: { ...ca, canh_bao_di_ung: " " } } } as unknown as EncounterContext;
  assert.equal(loadVisit(actor, "LK-000003", deps({ resolveContext: () => noAllergy })).bar.allergy, null);
  const withRecord = loadVisit(actor, "LK-000001", deps({ resolveContext: () => { throw new ClinicalError("x", 404); } }));
  assert.equal(withRecord.record?.id, "enc-LK-000001");
  assert.equal(withRecord.record?.updated_at, null); // nguồn fixture không có phiếu đầy đủ
});

test("visit_falls_back_to_patient_profile_without_context_and_404s_out_of_scope", () => {
  const v = loadVisit(actor, "LK-000004", deps({ resolveContext: () => { throw new ClinicalError("Không tìm thấy mã khám.", 404); } }));
  assert.equal(v.bar.allergy, null);
  assert.equal(v.bar.vitals_line, null);
  assert.equal(v.bar.patient_id, "000126");
  assert.throws(() => loadVisit(actor, "LK-000011", deps()), (e) => e instanceof ClinicHttpError && e.status === 404);
});
