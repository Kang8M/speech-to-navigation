// Tạo dữ liệu giả cho dashboard/bệnh nhân: các phiếu khám cũ (data/clinic/history) và ngữ cảnh khám cho
// bệnh nhân mới (data/eform/encounter-contexts.json). Chạy: npm run tao-lich-su-clinic. Chạy lại là ghi đè đúng các file này.
import fs from "node:fs";
import path from "node:path";
import { emptyDefinition, emptyEncounter, parseEncounter } from "@/shared/clinical/schema";
import type { Diagnosis, Encounter, ServiceGroup, ServiceOrder } from "@/shared/clinical/types";

const root = process.cwd();
const dir = path.join(root, "data", "clinic", "history");
fs.mkdirSync(dir, { recursive: true });

interface Spec {
  id: string;
  patient: string;
  doctor: string;
  at: string;
  appointment: string | null;
  status: Encounter["status"];
  summary: string | null;
  reason: string;
  history: string;
  exam: string;
  dx: { icd: string; text: string } | null;
  service: string | null;
  advice: string | null;
}

const SPECS: Spec[] = [
  { id: "7a1c0001-0000-4000-8000-000000000001", patient: "GIA-000123", doctor: "user_bs02", at: "2026-10-20T09:00:00+07:00", appointment: null, status: "hoan_thanh_kham",
    summary: "Viêm mũi dị ứng, đã dặn dùng thuốc xịt mũi (dữ liệu giả)", reason: "Ngạt mũi, hắt hơi buổi sáng", history: "Ngạt mũi từng đợt 2 tuần, hắt hơi nhiều, không sốt.",
    exam: "Niêm mạc mũi nhợt, cuốn mũi dưới phù nề hai bên.", dx: { icd: "J30.4", text: "Viêm mũi dị ứng" }, service: "Nội soi mũi", advice: "Xịt mũi theo chỉ định, tránh khói bụi, tái khám sau 4 tuần." },
  { id: "7a1c0001-0000-4000-8000-000000000002", patient: "GIA-000123", doctor: "user_bs01", at: "2026-09-05T14:30:00+07:00", appointment: null, status: "hoan_thanh_kham",
    summary: null, reason: "Đau tai phải", history: "Đau tai phải 3 ngày, nghe kém nhẹ.",
    exam: "Màng nhĩ phải đục, giảm di động.", dx: { icd: "H66.9", text: "Viêm tai giữa phải" }, service: null, advice: "Uống thuốc đủ liều, giữ tai khô." },
  { id: "7a1c0001-0000-4000-8000-000000000003", patient: "GIA-000456", doctor: "user_bs01", at: "2026-11-15T09:00:00+07:00", appointment: "LK-GIA-0450", status: "hoan_thanh_kham",
    summary: "Viêm họng cấp, hẹn tái khám (dữ liệu giả)", reason: "Đau họng, ho", history: "Đau họng 2 ngày, ho khan, sốt nhẹ.",
    exam: "Họng đỏ, amidan quá phát độ II, không mủ.", dx: { icd: "J02.9", text: "Viêm họng cấp" }, service: null, advice: "Súc họng nước muối, uống nhiều nước." },
  { id: "7a1c0001-0000-4000-8000-000000000004", patient: "GIA-000456", doctor: "user_bs01", at: "2026-11-15T16:00:00+07:00", appointment: "LK-GIA-0451", status: "cho_kq_cls",
    summary: "Chờ kết quả cận lâm sàng (dữ liệu giả)", reason: "Chóng mặt tái phát", history: "Chóng mặt từng cơn, kéo dài vài phút.",
    exam: "Nystagmus (-), Romberg (-).", dx: null, service: "Đo thính lực đồ", advice: null },
  // Lần khám trước của ca giả lập GL-04 (tái khám viêm tai giữa).
  { id: "7a1c0001-0000-4000-8000-000000000005", patient: "GIA-GL04", doctor: "user_bs01", at: "2026-11-21T09:30:00+07:00", appointment: null, status: "hoan_thanh_kham",
    summary: "Viêm tai giữa cấp tai phải, kháng sinh 7 ngày, hẹn tái khám (dữ liệu giả)", reason: "Đau tai phải, sốt nhẹ", history: "Đau tai phải 3 ngày, sốt nhẹ, nghe kém nhẹ tai phải.",
    exam: "Màng nhĩ phải đỏ, phồng, giảm di động.", dx: { icd: "H66.9", text: "Viêm tai giữa cấp tai phải" }, service: null, advice: "Uống kháng sinh đủ 7 ngày, giữ tai khô, tái khám sau 9 ngày." },
];

function build(spec: Spec): Encounter {
  const record = emptyEncounter({ id: spec.id, patientId: spec.patient, doctorId: spec.doctor, now: spec.at });
  record.appointment_id = spec.appointment;
  record.status = spec.status;
  record.tom_tat = spec.summary;
  record.phieu_kham.ly_do_kham = spec.reason;
  record.phieu_kham.benh_su = spec.history;
  record.phieu_kham.kham_toan_than = "Tỉnh, tiếp xúc tốt.";
  record.phieu_kham.kham_chuyen_khoa.mo_ta = spec.exam;
  record.phieu_kham.huong_dieu_tri = spec.advice;
  if (spec.dx) {
    const dx = emptyDefinition<Diagnosis>("diagnosis");
    Object.assign(dx, { id: `${spec.id.slice(0, -2)}d1` });
    Object.assign(dx.noi_dung, { giai_doan: "ra_vien", mo_ta: spec.dx.text, muc_do_khang_dinh: "xac_dinh", vai_tro: "chinh" });
    Object.assign(dx.icd, { code_system: "ICD-10", code: spec.dx.icd, display: spec.dx.text, trang_thai: "bac_si_chon" });
    record.chan_doan.push(dx);
  }
  if (spec.service) {
    const order = emptyDefinition<ServiceOrder>("serviceOrder");
    const group = emptyDefinition<ServiceGroup>("serviceGroup");
    Object.assign(group, { id: `${spec.id.slice(0, -2)}g1`, chan_doan_lich_su_lam_sang: spec.reason });
    record.chi_dinh.groups.push(group);
    Object.assign(order, { id: `${spec.id.slice(0, -2)}s1`, trang_thai: "da_xac_nhan", group_id: group.id });
    Object.assign(order.noi_dung, { ten_dich_vu: spec.service, so_luong: 1, hanh_dong: "de_nghi_moi" });
    Object.assign(order.danh_muc, { display: spec.service, trang_thai: "bac_si_chon" });
    record.chi_dinh.items.push(order);
    record.chi_dinh.de_cap = "co_chi_dinh";
  } else {
    record.chi_dinh.de_cap = "khong_chi_dinh";
  }
  return parseEncounter(record);
}

for (const spec of SPECS) {
  fs.writeFileSync(path.join(dir, `${spec.id}.json`), JSON.stringify(build(spec), null, 2) + "\n", "utf8");
}
console.log(`Đã ghi ${SPECS.length} phiếu cũ giả vào ${path.relative(root, dir)}`);

// Ngữ cảnh khám cho bệnh nhân mới: nhân bản ngữ cảnh đầu, bỏ toàn bộ lịch sử/kết quả cũ.
const file = path.join(root, "data", "eform", "encounter-contexts.json");
const fixture = JSON.parse(fs.readFileSync(file, "utf8"));
const NEW = "LK-GIA-0458";
fixture.contexts = fixture.contexts.filter((c: { appointment_id: string }) => c.appointment_id !== NEW);
const template = structuredClone(fixture.contexts[0]);
const ca = template.ca;
Object.assign(ca, { pid: "GIA-000789", ma_luot_kham: NEW, ho_ten: "Lê Văn Mới", gioi_tinh: "Nam", canh_bao_di_ung: "" });
ca.lich_su = { tien_su_ban_than: [], tien_su_gia_dinh: [], benh_su: [], di_ung: [] };
ca.xet_nghiem = []; ca.chan_doan_hinh_anh = []; ca.can_lam_sang = [];
ca.danh_gia_ban_dau = [{ nhan: "Điều dưỡng đánh giá", gia_tri: "ĐD. X (user_dd01)" }];
Object.assign(template, { appointment_id: NEW, patient_id: "GIA-000789", age_months: 300 });
fixture.contexts.push(template);
fs.writeFileSync(file, JSON.stringify(fixture, null, 2) + "\n", "utf8");
console.log(`Đã thêm ngữ cảnh ${NEW} (bệnh nhân mới, chưa có lịch sử)`);

// 5 ca giả lập GL-01..GL-05 cho người test: 5 bệnh nhân, 5 lịch (neo về hôm nay, xem `neo_hom_nay`), 5 ngữ cảnh khám với phiếu trống (gia_tri = {}).
interface GlCase {
  n: number; pid: string; name: string; gender: "nam" | "nữ"; dob: string; ageMonths: number; time: string; content: string;
  allergy: string; vitals: { mach: number; nhiet_do: number; ha_tam_thu: number; ha_tam_truong: number; spo2: number; nhip_tho: number; chieu_cao: number; can_nang: number };
  pain: string; baseHistory: string; room: string; benhSu?: { ngay: string; noi_dung: string }; };
const GL: GlCase[] = [
  { n: 1, pid: "GIA-GL01", name: "Hoàng Thị Thử", gender: "nữ", dob: "1992-05-14", ageMonths: 414, time: "08:00", content: "Đau họng, sốt nhẹ 3 ngày (dữ liệu giả)",
    allergy: "", vitals: { mach: 88, nhiet_do: 37.8, ha_tam_thu: 112, ha_tam_truong: 72, spo2: 99, nhip_tho: 18, chieu_cao: 158, can_nang: 52 },
    pain: "3/10, họng", baseHistory: "Viêm amidan cấp năm 2024. Chưa ghi nhận bệnh mạn tính.", room: "Phòng khám TMH & Liên chuyên khoa" },
  { n: 2, pid: "GIA-GL02", name: "Phạm Văn Thử", gender: "nam", dob: "1974-08-03", ageMonths: 627, time: "08:30", content: "Ngạt mũi, chảy mũi kéo dài 3 tháng (dữ liệu giả)",
    allergy: "Penicillin", vitals: { mach: 76, nhiet_do: 36.8, ha_tam_thu: 128, ha_tam_truong: 82, spo2: 98, nhip_tho: 18, chieu_cao: 168, can_nang: 70 },
    pain: "0/10", baseHistory: "Viêm mũi dị ứng từ năm 2019. Dị ứng Penicillin (nổi mẩn).", room: "Phòng khám TMH & Liên chuyên khoa" },
  { n: 3, pid: "GIA-GL03", name: "Đỗ Bảo Mẫu", gender: "nam", dob: "2019-09-20", ageMonths: 86, time: "09:30", content: "Đau tai phải, sốt (dữ liệu giả)",
    allergy: "", vitals: { mach: 104, nhiet_do: 38.2, ha_tam_thu: 98, ha_tam_truong: 62, spo2: 99, nhip_tho: 24, chieu_cao: 122, can_nang: 23 },
    pain: "5/10, tai phải", baseHistory: "Viêm tai giữa cấp 1 lần năm 5 tuổi. Tiêm chủng đủ theo lịch.", room: "Phòng khám TMH & Liên chuyên khoa" },
  { n: 4, pid: "GIA-GL04", name: "Vũ Văn Mẫu", gender: "nam", dob: "1981-02-11", ageMonths: 549, time: "14:00", content: "Tái khám viêm tai giữa (dữ liệu giả)",
    allergy: "", vitals: { mach: 74, nhiet_do: 36.7, ha_tam_thu: 124, ha_tam_truong: 80, spo2: 99, nhip_tho: 17, chieu_cao: 170, can_nang: 68 },
    pain: "1/10, tai phải", baseHistory: "Viêm tai giữa cấp tai phải 21/11/2026.", room: "Phòng khám TMH & Liên chuyên khoa",
    benhSu: { ngay: "21/11/2026", noi_dung: "Đau tai phải 3 ngày, sốt nhẹ, nghe kém nhẹ. Màng nhĩ phải đỏ, phồng. Viêm tai giữa cấp tai phải; kháng sinh 7 ngày, hẹn tái khám sau 9 ngày." } },
  { n: 5, pid: "GIA-GL05", name: "Ngô Thị Mẫu", gender: "nữ", dob: "1998-06-25", ageMonths: 341, time: "15:00", content: "Ù tai, nghe kém tai trái 1 tuần (dữ liệu giả)",
    allergy: "", vitals: { mach: 72, nhiet_do: 36.6, ha_tam_thu: 108, ha_tam_truong: 68, spo2: 99, nhip_tho: 16, chieu_cao: 160, can_nang: 50 },
    pain: "2/10, tai trái", baseHistory: "Chưa ghi nhận bệnh mạn tính. Hay dùng tai nghe nhiều giờ mỗi ngày.", room: "Phòng khám TMH & Liên chuyên khoa" },
];
const glId = (c: GlCase) => `LK-GL-0${c.n}`;

// patients.json (JSON thụt 2 ô): bỏ bản cũ của GIA-GL*, thêm lại.
const patientsFile = path.join(root, "data", "clinic", "patients.json");
const patients = (JSON.parse(fs.readFileSync(patientsFile, "utf8")) as { id: string }[]).filter((p) => !p.id.startsWith("GIA-GL"));
const noIns = { known: false, enrolled: null, provider: null, plan: null, member_code: null, valid_from: null, valid_to: null };
for (const c of GL) patients.push({ id: c.pid, facility_id: "facility-prototype", full_name: c.name, date_of_birth: c.dob, gender: c.gender, insurance: { bhyt: { ...noIns }, bao_lanh: { ...noIns } },
  dong_y_xu_ly_ai: { trang_thai: true, luc: "2026-11-25T09:00:00+07:00" } } as { id: string });
fs.writeFileSync(patientsFile, JSON.stringify(patients, null, 2) + "\n", "utf8");

// appointments.json (mỗi lịch một dòng): `neo_hom_nay: true` = repository đổi ngày thành hôm nay (giờ VN), giữ giờ hẹn.
const apptFile = path.join(root, "data", "clinic", "appointments.json");
const apptLines = fs.readFileSync(apptFile, "utf8").split("\n").filter((l) => l.trim() !== "" && !l.includes('"LK-GL-'));
const closing = apptLines.pop();
apptLines[apptLines.length - 1] = apptLines[apptLines.length - 1].replace(/,?\s*$/, ",");
const glRows = GL.map((c) => "  " + JSON.stringify({ id: glId(c), facility_id: "facility-prototype", patient_id: c.pid, doctor_id: "user_bs01",
  starts_at: `2026-11-30T${c.time}:00+07:00`, ends_at: null, content: c.content, scheduling_status: "scheduled", neo_hom_nay: true }).replace(/","/g, '", "').replace(/":/g, '": ').replace(/,"/g, ', "').replace(/\{"/, "{ \"").replace(/\}$/, " }"));
apptLines.push(...glRows.map((l, i) => (i < glRows.length - 1 ? l + "," : l)), closing as string);
fs.writeFileSync(apptFile, apptLines.join("\n") + "\n", "utf8");

// Ngữ cảnh khám: phiếu trống (gia_tri = {}), lịch sử ngắn.
const fixture2 = JSON.parse(fs.readFileSync(file, "utf8"));
fixture2.contexts = fixture2.contexts.filter((c: { appointment_id: string }) => !c.appointment_id.startsWith("LK-GL-"));
for (const c of GL) {
  const row = structuredClone(fixture2.contexts.find((x: { appointment_id: string }) => x.appointment_id === NEW));
  const ca = row.ca;
  Object.assign(ca, { pid: c.pid, ma_luot_kham: glId(c), ho_ten: c.name, gioi_tinh: c.gender === "nam" ? "Nam" : "Nữ", canh_bao_di_ung: c.allergy, phong_kham: c.room,
    sinh_hieu: c.vitals, trang_thai: "Đang khám", gia_tri: {}, chinh_sua_cuoi: { nguoi: "user_dd01", luc: "30/11/2026 07:45" }, dong_bo_cls: "30/11/2026 07:40" });
  ca.danh_gia_ban_dau = [{ nhan: "Điều dưỡng đánh giá", gia_tri: "ĐD. X (user_dd01)" }, { nhan: "Mức độ đau", gia_tri: c.pain }];
  const entry = (ngay: string, noi_dung: string) => ({ ngay, bac_si: "BS. B", khoa: "TMH & Liên chuyên khoa", noi_dung });
  ca.lich_su = { tien_su_ban_than: [entry("20/11/2026", c.baseHistory)], tien_su_gia_dinh: [], benh_su: c.benhSu ? [entry(c.benhSu.ngay, c.benhSu.noi_dung)] : [],
    di_ung: c.allergy ? [{ ngay: "20/11/2026", loai_phieu: "Phiếu khám ngoại trú", loai: "Thuốc", thong_tin: `${c.allergy}: nổi mẩn`, nguoi: "user_bs04" }] : [] };
  Object.assign(row, { appointment_id: glId(c), patient_id: c.pid, age_months: c.ageMonths });
  fixture2.contexts.push(row);
}
fs.writeFileSync(file, JSON.stringify(fixture2, null, 2) + "\n", "utf8");
console.log(`Đã thêm ${GL.length} ca giả lập GL-01..GL-05 (bệnh nhân, lịch, ngữ cảnh)`);
