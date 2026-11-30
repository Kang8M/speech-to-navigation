import "server-only";
// Màn lượt khám: gom thông tin lịch, thanh bệnh nhân (từ ngữ cảnh khám phía server), hồ sơ đã có và lần khám trước.
// Chỉ đọc: tra hồ sơ theo mã lịch, không tạo mới.
import { encounterAgeMonths, resolveEncounterContext } from "@/server/clinical/encounter-context";
import { ClinicalError } from "@/server/clinical/repository";
import type { EncounterContext } from "@/shared/clinical/api";
import { formatGender } from "@/shared/clinic/format";
import { ageAt, toClinicDate } from "@/shared/clinic/schedule";
import type { VisitData, VisitPatientBar } from "@/shared/clinic/types";
import { ageLabelFromMonths, vitalsLine } from "@/shared/clinic/visit";
import { storeError } from "./errors";
import type { ClinicActor } from "./ports";
import { type ClinicServiceDeps, context, loadAppointment } from "./service";

export interface VisitDeps extends ClinicServiceDeps {
  /** Chỉ cho test. */
  resolveContext?: (actor: ClinicActor, appointmentId: string) => EncounterContext;
  ageMonths?: (context: EncounterContext) => number;
}

export function loadVisit(actor: ClinicActor, appointmentId: string, deps: VisitDeps = {}): VisitData {
  const item = loadAppointment(actor, appointmentId, deps);
  const { repo } = context(deps);
  const { patient, appointment } = item;

  let bar: VisitPatientBar;
  try {
    const resolve = deps.resolveContext ?? ((a, id) => resolveEncounterContext({ doctorId: a.doctor_id, facilityId: a.facility_id }, id));
    const ctx = resolve(actor, appointmentId);
    if (ctx.patientId !== appointment.patient_id) throw storeError(`Ngữ cảnh ${appointmentId} lệch bệnh nhân của lịch`);
    const ca = ctx.data.ca;
    bar = {
      full_name: ca.ho_ten,
      gender: ca.gioi_tinh || null,
      age_label: ageLabelFromMonths((deps.ageMonths ?? encounterAgeMonths)(ctx)),
      patient_id: ca.pid,
      allergy: ca.canh_bao_di_ung.trim() === "" ? null : ca.canh_bao_di_ung.trim(),
      vitals_line: vitalsLine(ca.sinh_hieu),
    };
  } catch (error) {
    // Lịch chưa có ngữ cảnh khám mẫu: vẫn hiện được danh tính từ hồ sơ bệnh nhân, chưa có dị ứng/sinh hiệu.
    if (!(error instanceof ClinicalError)) throw error;
    bar = {
      full_name: patient.full_name,
      gender: patient.gender,
      age_label: ageAt(patient.date_of_birth, toClinicDate(appointment.starts_at)),
      patient_id: patient.id,
      allergy: null,
      vitals_line: null,
    };
  }
  if (bar.gender) bar = { ...bar, gender: formatGender(bar.gender) };

  const own = item.encounter_id
    ? repo.readEncounter(actor.facility_id, patient.id, item.encounter_id)
    : null;
  const record = item.encounter_id ? { id: item.encounter_id, updated_at: own?.audit.updated_at ?? null } : null;

  // Lần khám trước: phiếu gần nhất của chính bệnh nhân (không gắn lịch này) có giờ khám trước giờ hẹn.
  const prior = repo
    .listPatientEncounters(actor.facility_id, patient.id)
    .filter((e) => e.appointment_id !== appointment.id && Date.parse(e.encounter_at) < Date.parse(appointment.starts_at))
    .sort((a, b) => Date.parse(b.encounter_at) - Date.parse(a.encounter_at))[0];
  const prior_visit = prior
    ? { date: toClinicDate(prior.encounter_at), summary: prior.summary ?? "Chưa có tóm tắt" }
    : null;

  return { item, bar, record, prior_visit };
}
