import "server-only";
// "Làm lại ca này": đưa một lượt khám về như chưa khám để người test sau dùng lại.
// KHÔNG xóa: hồ sơ (và khóa ghi âm liên quan) được chuyển sang thư mục lưu trữ đã gitignore (data/clinical/da-lam-lai).
import fs from "node:fs";
import path from "node:path";
import { ClinicalError, ClinicalRepository } from "@/server/clinical/repository";
import { ClinicHttpError, storeError } from "./errors";
import type { ClinicActor } from "./ports";
import { type ClinicServiceDeps, loadAppointment } from "./service";

const clinicalDir = () => path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "clinical");

export interface ResetDeps extends ClinicServiceDeps {
  /** Chỉ cho test: thư mục hồ sơ đang khám, thư mục lưu trữ, thư mục khóa ghi âm. */
  encountersDir?: string;
  archiveDir?: string;
  leaseDir?: string;
}

export interface ResetResult {
  appointment_id: string;
  /** false = lượt này chưa có hồ sơ nên không có gì để làm lại. */
  reset: boolean;
}

const safeName = (value: string) => value.replace(/[^A-Za-z0-9._-]/g, "_");

export function resetVisit(actor: ClinicActor, appointmentId: string, deps: ResetDeps = {}): ResetResult {
  // 404 khi lịch ngoài phạm vi bác sĩ/cơ sở hoặc không tồn tại.
  const item = loadAppointment(actor, appointmentId, deps);
  const encountersDir = deps.encountersDir ?? path.join(clinicalDir(), "encounters");
  const archiveRoot = deps.archiveDir ?? path.join(clinicalDir(), "da-lam-lai");
  const leaseDir = deps.leaseDir ?? path.join(clinicalDir(), "recording-leases");

  try {
    const store = new ClinicalRepository(encountersDir);
    const record = store.findByAppointment(actor.facility_id, appointmentId);
    if (!record) return { appointment_id: appointmentId, reset: false };
    if (record.patient_id !== item.appointment.patient_id || record.examiner_id !== actor.doctor_id) {
      throw new ClinicHttpError(409, "Hồ sơ của lượt này không khớp bệnh nhân hoặc bác sĩ nên không làm lại được.");
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = path.join(archiveRoot, `${stamp}_${safeName(appointmentId)}_${record.id}`);
    fs.mkdirSync(target, { recursive: true });
    // Khóa ghi âm của hồ sơ này (theo phiên và theo thiết bị) đi cùng hồ sơ; khóa của hồ sơ khác để nguyên.
    if (fs.existsSync(leaseDir)) {
      for (const name of fs.readdirSync(leaseDir).filter((file) => file.endsWith(".json"))) {
        const file = path.join(leaseDir, name);
        let owner: unknown;
        try { owner = (JSON.parse(fs.readFileSync(file, "utf8")) as { encounter_id?: unknown }).encounter_id; } catch { continue; }
        if (owner === record.id) fs.renameSync(file, path.join(target, `lease-${name}`));
      }
    }
    // Hồ sơ chuyển sau cùng: nếu bước trước lỗi thì lượt vẫn còn nguyên hồ sơ, bấm lại được.
    fs.renameSync(path.join(encountersDir, `${record.id}.json`), path.join(target, "encounter.json"));
    return { appointment_id: appointmentId, reset: true };
  } catch (error) {
    if (error instanceof ClinicHttpError) throw error;
    if (error instanceof ClinicalError) {
      if (error.status === 409 || error.status === 403 || error.status === 404) throw new ClinicHttpError(error.status, error.message);
      throw storeError(error.message);
    }
    throw storeError(error instanceof Error ? error.message : String(error));
  }
}
