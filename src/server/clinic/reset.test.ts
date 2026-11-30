import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ClinicalRepository } from "@/server/clinical/repository";
import { emptyEncounter } from "@/shared/clinical/schema";
import { ClinicHttpError } from "./errors";
import type { ClinicActor } from "./ports";
import { resetVisit } from "./reset";
import { createTestClinicRepository } from "./testing";

const actor: ClinicActor = { doctor_id: "BS01", facility_id: "CS01" };
const deps = { now: () => "2026-11-14T03:00:00.000Z", repo: createTestClinicRepository(), contexts: { find: () => null } };

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "reset-visit-"));
  const dirs = { encountersDir: path.join(root, "encounters"), archiveDir: path.join(root, "da-lam-lai"), leaseDir: path.join(root, "leases") };
  fs.mkdirSync(dirs.leaseDir, { recursive: true });
  return { root, dirs, store: new ClinicalRepository(dirs.encountersDir) };
}
function seed(store: ClinicalRepository, appointmentId: string, patientId: string) {
  const record = emptyEncounter({ id: "x", patientId, doctorId: "BS01", now: "2026-11-14T02:00:00.000Z" });
  record.facility_id = "CS01";
  record.appointment_id = appointmentId;
  return store.create(record);
}

test("reset_visit_archives_record_and_its_leases_without_deleting", () => {
  const { root, dirs, store } = sandbox();
  const mine = seed(store, "LK-000003", "000125");
  const other = seed(store, "LK-000004", "000126");
  fs.writeFileSync(path.join(dirs.leaseDir, "session-a.json"), JSON.stringify({ encounter_id: mine.id }));
  fs.writeFileSync(path.join(dirs.leaseDir, "device-a.json"), JSON.stringify({ encounter_id: mine.id }));
  fs.writeFileSync(path.join(dirs.leaseDir, "session-b.json"), JSON.stringify({ encounter_id: other.id }));
  const result = resetVisit(actor, "LK-000003", { ...deps, ...dirs });
  assert.deepEqual(result, { appointment_id: "LK-000003", reset: true });
  assert.equal(store.findByAppointment("CS01", "LK-000003"), null, "lượt về như chưa có hồ sơ");
  assert.ok(store.findByAppointment("CS01", "LK-000004"), "hồ sơ của lượt khác còn nguyên");
  assert.deepEqual(fs.readdirSync(dirs.leaseDir), ["session-b.json"]);
  const [archived] = fs.readdirSync(dirs.archiveDir);
  assert.match(archived, /LK-000003/);
  const files = fs.readdirSync(path.join(dirs.archiveDir, archived)).sort();
  assert.deepEqual(files, ["encounter.json", "lease-device-a.json", "lease-session-a.json"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dirs.archiveDir, archived, "encounter.json"), "utf8")).id, mine.id);
  // Làm lại lần nữa: không còn gì.
  assert.deepEqual(resetVisit(actor, "LK-000003", { ...deps, ...dirs }), { appointment_id: "LK-000003", reset: false });
  fs.rmSync(root, { recursive: true, force: true });
});

test("reset_visit_rejects_out_of_scope_and_mismatched_records", () => {
  const { root, dirs, store } = sandbox();
  const status = (id: string) => { try { resetVisit(actor, id, { ...deps, ...dirs }); return "ok"; } catch (e) { return e instanceof ClinicHttpError ? e.status : "other"; } };
  assert.equal(status("LK-999999"), 404);
  assert.equal(status("LK-000011"), 404); // bác sĩ khác
  seed(store, "LK-000003", "000999"); // hồ sơ lệch bệnh nhân của lịch
  assert.equal(status("LK-000003"), 409);
  assert.ok(store.findByAppointment("CS01", "LK-000003"), "không chuyển khi lệch");
  fs.rmSync(root, { recursive: true, force: true });
});
