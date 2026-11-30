import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getDemoClinicalActor } from "@/server/clinical/encounter-context";
import type { ClinicActor } from "./ports";

let override: ClinicActor | null = null;

/** Chỉ cho test: đặt actor khác; truyền null để trở về actor thật. */
export function setClinicActorForTest(actor: ClinicActor | null): void {
  override = actor;
}

/** Actor phía server, quy đổi từ actor demo của lớp clinical. Client không được chọn actor. */
export function getClinicActor(): ClinicActor {
  if (override) return override;
  const actor = getDemoClinicalActor();
  return Object.freeze({ doctor_id: actor.doctorId, facility_id: actor.facilityId });
}

/** Phòng khám hiển thị trên thanh app. Dữ liệu giả: chưa có nguồn phòng khám thật trong prototype. */
export const PHONG_KHAM_GIA = "Times City (OPD - Liên chuyên khoa)";

/** Tên bác sĩ demo (từ `data/clinic/directory-demo.json`) và phòng giả, để hiển thị trên thanh app. */
export function getClinicActorDisplay(): { doctorName: string; room: string } {
  const { doctor_id } = getClinicActor();
  let doctorName = doctor_id;
  try {
    const dir = JSON.parse(readFileSync(path.join(process.cwd(), "data/clinic/directory-demo.json"), "utf8")) as {
      doctors?: { id: string; name: string }[];
    };
    doctorName = dir.doctors?.find((d) => d.id === doctor_id)?.name ?? doctor_id;
  } catch {
    // Không đọc được danh bạ demo thì hiện mã bác sĩ.
  }
  return { doctorName, room: PHONG_KHAM_GIA };
}
