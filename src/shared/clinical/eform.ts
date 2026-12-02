import { z } from "zod";
import type { CatalogItem } from "../types";
import type { DongChiDinh, DongThuoc } from "../eform/dien-phieu";
import type { Truong } from "../eform/types";
import type { Diagnosis, Encounter, PrescriptionItem, ServiceOrder, Source } from "./types";
import { emptyDefinition, parseEncounter } from "./schema";
import { DON_THUOC_TRONG } from "./approvals";

const TEXT_FIELDS = {
  ly_do: "ly_do_kham", benh_su: "benh_su", tien_su_ban_than: "tien_su_ban_than",
  tien_su_gia_dinh: "tien_su_gia_dinh", kham_toan_than: "kham_toan_than", kham_khac: "kham_khac",
  ghi_chu_kq: "ghi_chu_ket_qua", huong_dieu_tri: "huong_dieu_tri", loi_dan: "loi_dan",
} as const;
const IDS = new Set([...Object.keys(TEXT_FIELDS), "thoi_gian_kham", "noi_gioi_thieu", "di_ung", "di_ung_loai", "di_ung_mo_ta", "thuoc_dang_dung", "thuoc_dang_dung_mo_ta", "co_pttt", "kham_chuyen_khoa", "icd_ban_dau", "mo_ta_ban_dau", "icd_ra_vien", "mo_ta_ra_vien", "icd_kem_theo", "giai_doan_kem_theo", "da_xu_ly", "hen_tai_kham", "ngay_tai_kham", "tinh_trang_ra_vien", "bs_uy_quyen", "chuyen_noi_soi", "xn_benh_tat", "xn_bhxh", "xn_me"]);
const STATUS = {
  "Đang khám": "dang_kham", "Chờ KQ CLS": "cho_kq_cls", "Hoàn thành khám": "hoan_thanh_kham",
  "Nhập nội trú": "nhap_noi_tru", "Chuyển cấp cứu": "chuyen_cap_cuu", "Chuyển CSKCB BHYT": "chuyen_cskcb_bhyt", "Không khám": "khong_kham",
} as const;
const OUTCOME = { "Khỏi": "khoi", "Đỡ, giảm": "do_giam", "Chưa thay đổi": "chua_thay_doi", "Nặng hơn": "nang_hon", "Khác": "khac" } as const;
const fieldSchema = z.object({ value: z.string().max(20000), nguon: z.enum(["cu", "ai", "xem", "sua", "bs"]).nullable() }).strict();
const snapshotSchema = z.object({
  chiDinhLyDo: z.string().max(10000).optional(),
  chiDinhDeCap: z.enum(["chua_de_cap", "khong_chi_dinh", "co_chi_dinh"]).optional(),
  fields: z.record(z.string().refine(key => IDS.has(key), "Trường không thuộc phiếu khám."), fieldSchema),
  chiDinh: z.array(z.object({
    id: z.string().max(100).optional(), ma: z.string().max(200), ten: z.string().trim().min(1).max(1000),
    vi_tri: z.string().max(1000).optional(), ben: z.enum(["phai", "trai", "hai_ben", "khong_ap_dung"]).nullable().optional(),
    so_luong: z.string().max(30), ghi_chu: z.string().max(5000),
    nguon: z.enum(["cu", "ai", "xem", "sua", "bs"]), ung_vien: z.array(z.unknown()).max(100).transform(() => [] as CatalogItem[]), tu_ai: z.boolean().optional(), thoi_quen: z.boolean().optional(),
  }).strict()).max(200),
  donThuocDeCap: z.enum(["chua_de_cap", "khong_ke_don", "co_ke_don"]).optional(),
  donThuoc: z.array(z.object({
    id: z.string().max(100).optional(), ma: z.string().max(200), ten: z.string().trim().min(1).max(1000),
    ham_luong: z.string().max(500), duong_dung: z.string().max(500), lieu_moi_lan: z.string().max(500),
    khi_can: z.boolean(), so_lan_ngay: z.string().max(30), thoi_diem: z.string().max(500), so_ngay: z.string().max(30),
    so_luong_ke: z.string().max(30), ghi_chu: z.string().max(5000),
    nguon: z.enum(["cu", "ai", "xem", "sua", "bs"]), ung_vien: z.array(z.unknown()).max(100).transform(() => [] as CatalogItem[]), tu_ai: z.boolean().optional(), thoi_quen: z.boolean().optional(),
  }).strict()).max(50).optional(),
  trangThai: z.enum(Object.keys(STATUS) as [keyof typeof STATUS, ...Array<keyof typeof STATUS>]),
}).strict();
export type EformSnapshot = z.infer<typeof snapshotSchema>;
export const parseEformSnapshot = (input: unknown): EformSnapshot => snapshotSchema.parse(input);
const text = (value: string) => value.trim() || null;
/** Danh sách thuốc đang dùng của hồ sơ thành một đoạn chữ cho ô "Tên thuốc, liều, cách dùng" */
const thuocDangDungText = (rows: Encounter["phieu_kham"]["thuoc_dang_dung"]) =>
  rows.map(item => [item.ten, item.ham_luong, item.cach_dung].map(part => part?.trim()).filter(Boolean).join(" ")).filter(Boolean).join("; ");
const csv = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);
const yesNo = (value: string): boolean | null => value === "Có" || value === "NB có" ? true : value === "Không" || value === "NB không có" ? false : null;
const localTime = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(0, 16);
const nguon = (source: Source | undefined): Truong["nguon"] => !source ? "cu" : source.nguon === "ai" ? (["chap_nhan", "da_sua"].includes(source.review.trang_thai) ? "ai" : "xem") : source.nguon === "nhap_tay" ? "bs" : "cu";

/** Câu đã bắt đầu bằng đúng nhãn ("Tai: ống tai sạch"): không thêm nhãn lần nữa (không phân biệt hoa thường, bỏ khoảng trắng đầu) */
const daCoNhan = (value: string, label: string) => {
  const chuan = (text: string) => text.normalize("NFC").toLocaleLowerCase("vi");
  const dau = chuan(value).trimStart();
  return dau.startsWith(chuan(label)) && /^\s*:/u.test(dau.slice(label.length));
};

export function specialistText(note: Encounter["phieu_kham"]["kham_chuyen_khoa"]): string {
  if (note.mo_ta) return note.mo_ta;
  return ([["tai", "Tai"], ["mui", "Mũi"], ["vom", "Vòm"], ["hong", "Họng"]] as const)
    .filter(([key]) => note[key]).map(([key, label]) => daCoNhan(note[key]!, label) ? note[key]! : `${label}: ${note[key]}`).join("\n");
}

/** Full snapshot of the two supported screens; preserves non-UI structured fields in base. */
export function applyEformSnapshot(base: Encounter, input: EformSnapshot, context: { now: string; newId: () => string; services: CatalogItem[]; drugs: CatalogItem[]; icd?: { ma: string; ten: string }[] }): Encounter {
  const result = structuredClone(base);
  const note = result.phieu_kham;
  const fields = input.fields;
  const get = (id: string) => fields[id]?.value ?? "";
  const at = (object: unknown, pointer: string): unknown => pointer.split("/").slice(1).reduce<unknown>((value, key) => value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined, object);
  const record = (id: string, pointer: string) => {
    if (JSON.stringify(at(base, pointer)) === JSON.stringify(at(result, pointer))) return;
    result.nguon_du_lieu = result.nguon_du_lieu.filter(item => item.field_path !== pointer && !item.field_path.startsWith(`${pointer}/`) && !pointer.startsWith(`${item.field_path}/`));
    const source = emptyDefinition<Source>("source");
    Object.assign(source, { field_path: pointer, nguon: ["ai", "xem"].includes(fields[id]?.nguon ?? "") ? "ai" : fields[id]?.nguon === "cu" ? "he_thong" : "nhap_tay", source_system: "prototype-eform" });
    result.nguon_du_lieu.push(source);
  };
  for (const [id, key] of Object.entries(TEXT_FIELDS)) if (id in fields) {
    note[key as typeof TEXT_FIELDS[keyof typeof TEXT_FIELDS]] = text(get(id));
    record(id, `/phieu_kham/${key}`);
  }
  if ("thoi_gian_kham" in fields && get("thoi_gian_kham")) {
    const time = get("thoi_gian_kham");
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time)) throw new Error("Thời gian khám không hợp lệ.");
    result.encounter_at = `${time}:00+07:00`;
  }
  if ("noi_gioi_thieu" in fields) result.referral_source = get("noi_gioi_thieu") === "Tự đến" ? "tu_den" : get("noi_gioi_thieu") === "Cơ quan y tế" ? "co_quan_y_te" : null;
  for (const id of ["co_pttt", "da_xu_ly"] as const) if (id in fields) { note[id] = yesNo(get(id)); record(id, `/phieu_kham/${id}`); }
  if ("thuoc_dang_dung" in fields) {
    note.co_thuoc_dang_dung = yesNo(get("thuoc_dang_dung"));
    if (note.co_thuoc_dang_dung === false) note.thuoc_dang_dung = [];
    record("thuoc_dang_dung", "/phieu_kham/co_thuoc_dang_dung");
  }
  // Ô mô tả chỉ có nghĩa khi NB có thuốc đang dùng; chữ không đổi so với danh sách đã lưu thì giữ nguyên danh sách (AI có thể đã tách từng thuốc)
  if ("thuoc_dang_dung_mo_ta" in fields && note.co_thuoc_dang_dung === true && get("thuoc_dang_dung_mo_ta").trim() !== thuocDangDungText(note.thuoc_dang_dung)) {
    const mota = text(get("thuoc_dang_dung_mo_ta"));
    note.thuoc_dang_dung = mota ? [{ ten: mota, ham_luong: null, cach_dung: null, trang_thai: "dang_dung" }] : [];
    record("thuoc_dang_dung_mo_ta", "/phieu_kham/thuoc_dang_dung");
  }
  if ("di_ung" in fields) {
    note.di_ung.trang_thai = ({ "Có": "co", "Không": "khong", "Không xác định": "khong_xac_dinh" } as const)[get("di_ung")] ?? "chua_de_cap";
    if (note.di_ung.trang_thai !== "co") { note.di_ung.loai = []; note.di_ung.mo_ta = null; }
    record("di_ung", "/phieu_kham/di_ung/trang_thai");
    if (note.di_ung.trang_thai !== "co") {
      record("di_ung", "/phieu_kham/di_ung/loai");
      record("di_ung", "/phieu_kham/di_ung/mo_ta");
    }
  }
  if (note.di_ung.trang_thai === "co") {
    if ("di_ung_loai" in fields) { note.di_ung.loai = csv(get("di_ung_loai")); record("di_ung_loai", "/phieu_kham/di_ung/loai"); }
    if ("di_ung_mo_ta" in fields) { note.di_ung.mo_ta = text(get("di_ung_mo_ta")); record("di_ung_mo_ta", "/phieu_kham/di_ung/mo_ta"); }
  }
  if ("kham_chuyen_khoa" in fields && get("kham_chuyen_khoa") !== specialistText(note.kham_chuyen_khoa)) {
    note.kham_chuyen_khoa = { mo_ta: text(get("kham_chuyen_khoa")), tai: null, mui: null, vom: null, hong: null };
    record("kham_chuyen_khoa", "/phieu_kham/kham_chuyen_khoa");
  }
  if ("hen_tai_kham" in fields) {
    note.hen_tai_kham.co_hen = yesNo(get("hen_tai_kham"));
    if (note.hen_tai_kham.co_hen === false) note.hen_tai_kham = { co_hen: false, nguyen_van: null, sau_bao_lau: { value: null, unit: null }, ngay_cu_the: null };
    record("hen_tai_kham", "/phieu_kham/hen_tai_kham/co_hen");
  }
  if ("ngay_tai_kham" in fields && note.hen_tai_kham.co_hen !== false) {
    const day = text(get("ngay_tai_kham"));
    if (day && day !== note.hen_tai_kham.ngay_cu_the) { note.hen_tai_kham.nguyen_van = null; note.hen_tai_kham.sau_bao_lau = { value: null, unit: null }; }
    note.hen_tai_kham.ngay_cu_the = day;
    record("ngay_tai_kham", "/phieu_kham/hen_tai_kham/ngay_cu_the");
  }
  if ("tinh_trang_ra_vien" in fields) note.tinh_trang_ra_vien = OUTCOME[get("tinh_trang_ra_vien") as keyof typeof OUTCOME] ?? null;
  for (const id of ["chuyen_noi_soi", "xn_benh_tat", "xn_bhxh", "xn_me"] as const) if (id in fields) { result.thong_tin_khac[id] = yesNo(get(id)); record(id, `/thong_tin_khac/${id}`); }
  // Delegation is not accepted from client fields; session/HIS will own that relation.
  const diagnosis = (stage: "ban_dau" | "ra_vien" | "chua_ro", code: string, description: string, role: "chinh" | "kem_theo" = "chinh") => {
    const previous = result.chan_doan.find(item => item.noi_dung.giai_doan === stage && item.noi_dung.vai_tro === role && (role === "chinh" || item.icd.code === code))
      ?? result.chan_doan.find(item => item.noi_dung.vai_tro === "chua_ro" && (item.noi_dung.giai_doan === stage || item.noi_dung.giai_doan === "chua_ro") && (role === "chinh" || item.noi_dung.mo_ta === text(description)));
    if (previous && previous.noi_dung.giai_doan === stage && (previous.icd.code ?? "") === code && previous.noi_dung.mo_ta === text(description)) return structuredClone(previous);
    const row = previous ? structuredClone(previous) : emptyDefinition<Diagnosis>("diagnosis");
    row.id ||= context.newId();
    row.noi_dung = { giai_doan: stage, vai_tro: role, mo_ta: text(description), muc_do_khang_dinh: previous?.noi_dung.muc_do_khang_dinh ?? "chua_ro" };
    if (!previous || (previous.icd.code ?? "") !== code) {
      const match = context.icd?.find(item => item.ma === code);
      if (code && context.icd && !match) throw new Error("Mã ICD không có trong danh mục.");
      row.icd = { catalog_id: code || null, code_system: code ? "prototype-icd10" : null, code: code || null, display: match?.ten ?? (code ? description : null), catalog_version: null, trang_thai: code ? "bac_si_chon" : "chua_khop", ung_vien_ids: [] };
    }
    row.review = { trang_thai: "chua_duyet", reviewer_id: null, reviewed_at: null };
    return row;
  };
  for (const [stage, codeId, textId] of [["ban_dau", "icd_ban_dau", "mo_ta_ban_dau"], ["ra_vien", "icd_ra_vien", "mo_ta_ra_vien"]] as const) {
    if (!(codeId in fields) && !(textId in fields)) continue;
    const row = (get(codeId) || get(textId)) ? diagnosis(stage, get(codeId), get(textId)) : null;
    result.chan_doan = result.chan_doan.filter(item => item.id !== row?.id && !(item.noi_dung.giai_doan === stage && item.noi_dung.vai_tro === "chinh"));
    if (row) result.chan_doan.push(row);
  }
  if ("icd_kem_theo" in fields) {
    const rows = [...new Set(csv(get("icd_kem_theo")))].map(code => {
      const existing = result.chan_doan.find(item => item.noi_dung.vai_tro === "kem_theo" && item.icd.code === code);
      const stage = ({ "Ban đầu": "ban_dau", "Ra viện": "ra_vien", "Chưa rõ": "chua_ro" } as const)[get("giai_doan_kem_theo")];
      if (existing) {
        const row = structuredClone(existing);
        if (stage && stage !== row.noi_dung.giai_doan) {
          row.noi_dung.giai_doan = stage;
          row.review = { trang_thai: "chua_duyet", reviewer_id: null, reviewed_at: null };
        }
        return row;
      }
      return diagnosis(stage ?? "chua_ro", code, context.icd?.find(item => item.ma === code)?.ten ?? "", "kem_theo");
    });
    result.chan_doan = result.chan_doan.filter(item => item.noi_dung.vai_tro !== "kem_theo" || !item.icd.code).concat(rows);
  }
  result.status = STATUS[input.trangThai];
  const used = new Set<string>();
  const changedOrders = new Set<number>();
  const oldOrders = base.chi_dinh.items;
  result.chi_dinh.items = input.chiDinh.map((row, index) => {
    const previous = oldOrders.find(item => !used.has(item.id) && (row.id ? row.id === item.id : (item.danh_muc.code ?? "") === row.ma && (item.danh_muc.display ?? item.noi_dung.ten_dich_vu) === row.ten));
    if (previous) used.add(previous.id);
    const item = previous ? structuredClone(previous) : emptyDefinition<ServiceOrder>("serviceOrder");
    item.id ||= context.newId();
    let group = result.chi_dinh.groups.find(group => group.id === item.group_id) ?? result.chi_dinh.groups[0];
    if (!group) { group = { id: context.newId(), chan_doan_lich_su_lam_sang: null, room_id: base.room_id, bed_id: base.bed_id, requester_id: base.examiner_id, created_at: context.now }; result.chi_dinh.groups.push(group); }
    item.group_id = group.id;
    const number = row.so_luong.trim() ? Number(row.so_luong.replace(",", ".")) : null;
    if (number !== null && (!Number.isFinite(number) || number <= 0)) throw new Error("Số lượng dịch vụ phải là số dương.");
    const sameSelection = previous && (previous.danh_muc.code ?? "") === row.ma && (previous.danh_muc.display ?? previous.noi_dung.ten_dich_vu) === row.ten;
    const match = row.ma ? context.services.find(service => service.ma === row.ma) : undefined;
    if (row.ma && !match && !sameSelection) throw new Error("Dịch vụ không có trong danh mục.");
    Object.assign(item.noi_dung, { ten_dich_vu: sameSelection ? previous.noi_dung.ten_dich_vu : row.ten, so_luong: number, ghi_chu: text(row.ghi_chu) });
    if (row.vi_tri !== undefined) item.noi_dung.vi_tri = text(row.vi_tri);
    if (row.ben !== undefined) item.noi_dung.ben = row.ben;
    if (!sameSelection) item.danh_muc = { catalog_id: match?.ma ?? null, code_system: match ? "prototype-service" : null, code: match?.ma ?? null, display: match?.ten ?? null, catalog_version: null, trang_thai: match ? "bac_si_chon" : "chua_khop", ung_vien_ids: [] };
    item.chan_doan_ids = item.chan_doan_ids.filter(id => result.chan_doan.some(dx => dx.id === id));
    if (!previous || JSON.stringify({ ...item, review: null }) !== JSON.stringify({ ...previous, review: null })) {
      item.review = { trang_thai: "chua_duyet", reviewer_id: null, reviewed_at: null };
      item.trang_thai = "nhap";
      changedOrders.add(index);
    }
    return item;
  });
  result.chi_dinh.de_cap = result.chi_dinh.items.length ? "co_chi_dinh" : (input.chiDinhDeCap ?? base.chi_dinh.de_cap) === "khong_chi_dinh" ? "khong_chi_dinh" : "chua_de_cap";
  if (input.chiDinhLyDo !== undefined) {
    const reason = text(input.chiDinhLyDo);
    const currentGroup = result.chi_dinh.groups.at(-1);
    if (currentGroup) {
      currentGroup.chan_doan_lich_su_lam_sang = reason;
      record("clinicalInfo", `/chi_dinh/groups/${result.chi_dinh.groups.indexOf(currentGroup)}/chan_doan_lich_su_lam_sang`);
    }
    if (reason) for (const group of result.chi_dinh.groups) if (!group.chan_doan_lich_su_lam_sang) {
      group.chan_doan_lich_su_lam_sang = reason;
      record("clinicalInfo", `/chi_dinh/groups/${result.chi_dinh.groups.indexOf(group)}/chan_doan_lich_su_lam_sang`);
    }
  }
  // Absent donThuoc means "not part of this save": keep the stored prescription untouched.
  const changedDrugs = new Set<number>();
  /** Nguồn của dòng lưu trên hồ sơ: AI soạn (chưa sửa) → "ai"; tự điền theo thói quen (chưa sửa) → "lich_su"; còn lại bác sĩ nhập */
  const nguonDong = (row: { nguon: string; tu_ai?: boolean; thoi_quen?: boolean }): Source["nguon"] =>
    row.nguon === "ai" || (row.nguon === "xem" && row.tu_ai) ? "ai" : row.nguon === "xem" && row.thoi_quen ? "lich_su" : "nhap_tay";
  const nguonCuaDong = new Map<string, Source["nguon"]>();
  input.chiDinh.forEach((row, index) => nguonCuaDong.set(`/chi_dinh/items/${index}`, nguonDong(row)));
  (input.donThuoc ?? []).forEach((row, index) => nguonCuaDong.set(`/don_thuoc/items/${index}`, nguonDong(row)));
  if (input.donThuoc !== undefined) {
    const oldDrugs = (base.don_thuoc ?? DON_THUOC_TRONG).items;
    const usedDrugs = new Set<string>();
    const items = input.donThuoc.map((row, index) => {
      const previous = oldDrugs.find(item => !usedDrugs.has(item.id) && (row.id ? row.id === item.id : (item.danh_muc.code ?? "") === row.ma && (item.danh_muc.display ?? item.noi_dung.ten_thuoc) === row.ten));
      if (previous) usedDrugs.add(previous.id);
      const item = previous ? structuredClone(previous) : emptyDefinition<PrescriptionItem>("prescriptionItem");
      item.id ||= context.newId();
      const sameSelection = previous && (previous.danh_muc.code ?? "") === row.ma && (previous.danh_muc.display ?? previous.noi_dung.ten_thuoc) === row.ten;
      const match = row.ma ? context.drugs.find(drug => drug.ma === row.ma) : undefined;
      if (row.ma && !match && !sameSelection) throw new Error("Thuốc không có trong danh mục.");
      Object.assign(item.noi_dung, {
        ten_thuoc: sameSelection ? previous.noi_dung.ten_thuoc : row.ten, ham_luong: text(row.ham_luong), duong_dung: text(row.duong_dung), lieu_moi_lan: text(row.lieu_moi_lan),
        khi_can: row.khi_can, so_lan_ngay: text(row.so_lan_ngay), thoi_diem: text(row.thoi_diem), so_ngay: text(row.so_ngay), so_luong_ke: text(row.so_luong_ke), ghi_chu: text(row.ghi_chu),
      });
      if (!sameSelection) item.danh_muc = { catalog_id: match?.ma ?? null, code_system: match ? "prototype-drug" : null, code: match?.ma ?? null, display: match?.ten ?? null, catalog_version: null, trang_thai: match ? "bac_si_chon" : "chua_khop", ung_vien_ids: [] };
      item.chan_doan_ids = item.chan_doan_ids.filter(id => result.chan_doan.some(dx => dx.id === id));
      if (!previous) { item.requester_id = base.examiner_id; item.requested_at = context.now; }
      if (!previous || JSON.stringify({ ...item, review: null }) !== JSON.stringify({ ...previous, review: null })) {
        item.review = { trang_thai: "chua_duyet", reviewer_id: null, reviewed_at: null };
        changedDrugs.add(index);
      }
      return item;
    });
    result.don_thuoc = { de_cap: items.length ? "co_ke_don" : input.donThuocDeCap === "khong_ke_don" ? "khong_ke_don" : "chua_de_cap", items };
  }
  // Rebase unchanged row evidence by stable ID; never attach old evidence to an edited/deleted row.
  result.nguon_du_lieu = result.nguon_du_lieu.flatMap(source => {
    const match = /^\/(chi_dinh\/items|chan_doan|don_thuoc\/items)\/(\d+)(\/.*)?$/.exec(source.field_path);
    if (!match) return [source];
    const before = match[1] === "chan_doan" ? base.chan_doan : match[1] === "chi_dinh/items" ? base.chi_dinh.items : (base.don_thuoc ?? DON_THUOC_TRONG).items;
    const after = match[1] === "chan_doan" ? result.chan_doan : match[1] === "chi_dinh/items" ? result.chi_dinh.items : result.don_thuoc.items;
    const old = before[Number(match[2])];
    const index = old ? after.findIndex(item => item.id === old.id) : -1;
    if (index < 0 || JSON.stringify(old) !== JSON.stringify(after[index])) return [];
    return [{ ...source, field_path: `/${match[1]}/${index}${match[3] ?? ""}` }];
  });
  // Dòng đã đổi ghi nguồn mới; dòng không đổi giữ nguồn cũ, trừ khi bác sĩ đã xử lý (không còn cờ AI/thói quen) thì chuyển thành bác sĩ nhập
  const ghiNguonDong = (duongDan: string, doi: boolean) => {
    const muon = nguonCuaDong.get(duongDan) ?? "nhap_tay";
    const cu = result.nguon_du_lieu.find(item => item.field_path === duongDan);
    if (!doi && (!cu || !["ai", "lich_su"].includes(cu.nguon) || cu.nguon === muon)) return;
    result.nguon_du_lieu = result.nguon_du_lieu.filter(item => item.field_path !== duongDan);
    const source = emptyDefinition<Source>("source");
    Object.assign(source, { field_path: duongDan, nguon: muon, source_system: "prototype-eform" });
    result.nguon_du_lieu.push(source);
  };
  for (const index of changedDrugs) ghiNguonDong(`/don_thuoc/items/${index}`, true);
  for (const index of changedOrders) if (nguonCuaDong.get(`/chi_dinh/items/${index}`) !== "nhap_tay") ghiNguonDong(`/chi_dinh/items/${index}`, true);
  if (input.donThuoc !== undefined) result.don_thuoc.items.forEach((_, index) => { if (!changedDrugs.has(index)) ghiNguonDong(`/don_thuoc/items/${index}`, false); });
  result.chi_dinh.items.forEach((_, index) => { if (!changedOrders.has(index)) ghiNguonDong(`/chi_dinh/items/${index}`, false); });
  result.audit = { ...result.audit, updated_at: context.now, updated_by: base.examiner_id, approved_at: null, approved_by: null };
  return parseEncounter(result);
}

export function projectEform(record: Encounter): EformSnapshot {
  const fields: Record<string, Truong> = {};
  const set = (id: string, value: string | null, path = `/phieu_kham/${id}`) => {
    const sources = record.nguon_du_lieu.filter(item => item.field_path === path || path.startsWith(`${item.field_path}/`) || item.field_path.startsWith(`${path}/`));
    const source = sources.find(item => item.nguon === "ai" && item.review.trang_thai === "chua_duyet") ?? sources.find(item => item.field_path === path) ?? sources[0];
    fields[id] = { value: value ?? "", nguon: value ? nguon(source) : null };
  };
  const note = record.phieu_kham;
  for (const [id, key] of Object.entries(TEXT_FIELDS)) set(id, note[key as typeof TEXT_FIELDS[keyof typeof TEXT_FIELDS]], `/phieu_kham/${key}`);
  set("thoi_gian_kham", localTime(record.encounter_at));
  set("noi_gioi_thieu", record.referral_source === "tu_den" ? "Tự đến" : record.referral_source === "co_quan_y_te" ? "Cơ quan y tế" : null);
  set("di_ung", ({ co: "Có", khong: "Không", khong_xac_dinh: "Không xác định", chua_de_cap: "" })[note.di_ung.trang_thai]);
  set("di_ung_loai", note.di_ung.loai.join(","), "/phieu_kham/di_ung/loai"); set("di_ung_mo_ta", note.di_ung.mo_ta, "/phieu_kham/di_ung/mo_ta");
  const boolText = (value: boolean | null) => value === null ? "" : value ? "Có" : "Không";
  for (const id of ["co_pttt", "da_xu_ly"] as const) set(id, boolText(note[id]));
  set("thuoc_dang_dung", note.co_thuoc_dang_dung === null ? null : note.co_thuoc_dang_dung ? "NB có" : "NB không có", "/phieu_kham/co_thuoc_dang_dung");
  set("thuoc_dang_dung_mo_ta", note.co_thuoc_dang_dung ? thuocDangDungText(note.thuoc_dang_dung) : null, "/phieu_kham/thuoc_dang_dung");
  set("kham_chuyen_khoa", specialistText(note.kham_chuyen_khoa));
  set("hen_tai_kham", boolText(note.hen_tai_kham.co_hen)); set("ngay_tai_kham", note.hen_tai_kham.ngay_cu_the, "/phieu_kham/hen_tai_kham/ngay_cu_the");
  set("tinh_trang_ra_vien", Object.entries(OUTCOME).find(([, value]) => value === note.tinh_trang_ra_vien)?.[0] ?? null);
  for (const id of ["chuyen_noi_soi", "xn_benh_tat", "xn_bhxh", "xn_me"] as const) set(id, boolText(record.thong_tin_khac[id]));
  for (const [stage, codeId, textId] of [["ban_dau", "icd_ban_dau", "mo_ta_ban_dau"], ["ra_vien", "icd_ra_vien", "mo_ta_ra_vien"]] as const) {
    const dx = record.chan_doan.find(item => item.noi_dung.giai_doan === stage && item.noi_dung.vai_tro === "chinh")
      ?? record.chan_doan.find(item => item.noi_dung.giai_doan === stage && item.noi_dung.vai_tro === "chua_ro");
    set(codeId, dx?.icd.code ?? null); set(textId, dx?.noi_dung.mo_ta ?? null);
  }
  set("icd_kem_theo", record.chan_doan.filter(item => item.noi_dung.vai_tro === "kem_theo").map(item => item.icd.code).filter(Boolean).join(","));
  const stages = new Set(record.chan_doan.filter(item => item.noi_dung.vai_tro === "kem_theo").map(item => item.noi_dung.giai_doan));
  set("giai_doan_kem_theo", stages.size === 1 ? ({ ban_dau: "Ban đầu", ra_vien: "Ra viện", chua_ro: "Chưa rõ" })[[...stages][0]] : null);
  /** Dòng chưa duyệt còn nguồn AI (hoặc thói quen) trên hồ sơ: chiếu lại cờ tu_ai / thoi_quen để nhãn và nhắc In còn sau khi Lưu và tải lại */
  const coNguonDong = (duongDan: string, chuaDuyet: boolean): { nguon: "xem" | "bs" | "ai"; tu_ai?: true; thoi_quen?: true } => {
    if (!chuaDuyet) return { nguon: "bs" };
    const source = record.nguon_du_lieu.find(item => item.field_path === duongDan && item.review.trang_thai === "chua_duyet");
    if (source?.nguon === "ai") return { nguon: "ai", tu_ai: true };
    if (source?.nguon === "lich_su") return { nguon: "xem", thoi_quen: true };
    return { nguon: "xem" };
  };
  const rows: DongChiDinh[] = record.chi_dinh.items.map((item, index) => ({ id: item.id, ma: item.danh_muc.code ?? "", ten: item.danh_muc.display ?? item.noi_dung.ten_dich_vu ?? "Dịch vụ chưa có tên", vi_tri: item.noi_dung.vi_tri ?? "", ben: item.noi_dung.ben, so_luong: item.noi_dung.so_luong === null ? "" : String(item.noi_dung.so_luong), ghi_chu: item.noi_dung.ghi_chu ?? "", ...coNguonDong(`/chi_dinh/items/${index}`, item.review.trang_thai === "chua_duyet"), ung_vien: [] }));
  const drugRows: DongThuoc[] = (record.don_thuoc ?? DON_THUOC_TRONG).items.map((item, index) => ({ id: item.id, ma: item.danh_muc.code ?? "", ten: item.danh_muc.display ?? item.noi_dung.ten_thuoc ?? "Thuốc chưa có tên", ham_luong: item.noi_dung.ham_luong ?? "", duong_dung: item.noi_dung.duong_dung ?? "", lieu_moi_lan: item.noi_dung.lieu_moi_lan ?? "", khi_can: item.noi_dung.khi_can, so_lan_ngay: item.noi_dung.so_lan_ngay ?? "", thoi_diem: item.noi_dung.thoi_diem ?? "", so_ngay: item.noi_dung.so_ngay ?? "", so_luong_ke: item.noi_dung.so_luong_ke ?? "", ghi_chu: item.noi_dung.ghi_chu ?? "", ...coNguonDong(`/don_thuoc/items/${index}`, item.review.trang_thai === "chua_duyet"), ung_vien: [] }));
  return parseEformSnapshot({ fields, chiDinh: rows, donThuoc: drugRows, donThuocDeCap: (record.don_thuoc ?? DON_THUOC_TRONG).de_cap, chiDinhLyDo: record.chi_dinh.groups.at(-1)?.chan_doan_lich_su_lam_sang ?? "", chiDinhDeCap: record.chi_dinh.de_cap, trangThai: Object.entries(STATUS).find(([, value]) => value === record.status)?.[0] ?? "Đang khám" });
}
