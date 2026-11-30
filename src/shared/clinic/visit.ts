// Hiển thị thanh bệnh nhân của màn lượt khám: hàm thuần, không I/O.
import type { ClinicDate } from "./types";

export interface VisitVitals {
  mach: number;
  nhiet_do: number;
  ha_tam_thu: number;
  ha_tam_truong: number;
  spo2: number;
  chieu_cao: number;
  can_nang: number;
}

const decimal = (n: number, digits: number) => n.toFixed(digits).replace(".", ",");

/** BMI làm tròn 1 chữ số; null nếu thiếu hoặc vô lý (chiều cao/cân nặng <= 0). */
export function bmiOf(heightCm: number, weightKg: number): number | null {
  if (!Number.isFinite(heightCm) || !Number.isFinite(weightKg) || heightCm <= 0 || weightKg <= 0) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

/** "M 88 · T 37,8°C · HA 112/72 · SpO2 99% · BMI 20,8" (bỏ BMI nếu không tính được). */
export function vitalsLine(v: VisitVitals): string {
  const parts = [`M ${v.mach}`, `T ${decimal(v.nhiet_do, 1)}°C`, `HA ${v.ha_tam_thu}/${v.ha_tam_truong}`, `SpO2 ${v.spo2}%`];
  const bmi = bmiOf(v.chieu_cao, v.can_nang);
  if (bmi !== null) parts.push(`BMI ${decimal(bmi, 1)}`);
  return parts.join(" · ");
}

/** Tuổi từ số tháng: dưới 12 tháng ghi tháng, còn lại ghi tuổi tròn. */
export function ageLabelFromMonths(months: number): string {
  return months < 12 ? `${months} tháng` : `${Math.floor(months / 12)} tuổi`;
}

/** "Lần khám trước: 21/11/2026 – tóm tắt" */
export function priorVisitLine(date: ClinicDate, summary: string): string {
  const [y, m, d] = date.split("-");
  return `Lần khám trước: ${d}/${m}/${y} – ${summary}`;
}
