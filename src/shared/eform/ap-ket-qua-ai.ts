// Áp thẳng kết quả AI (lượt chạy trích lâm sàng) vào phiếu: chọn thay đổi nào áp được, ô nào mới, ô nào là AI đoán.
// Hàm thuần, không gọi mạng. Màn hình gọi /api/clinical/changes để lấy bộ đề xuất của server rồi dùng kế hoạch này.
import { applyClinicalChanges, type ClinicalChange, type ClinicalChangeSet } from "../clinical/changes";
import { projectEform } from "../clinical/eform";
import type { AiOutput, Encounter, ServiceOrder } from "../clinical/types";
import type { DongChiDinh } from "./dien-phieu";
import { icdChacChan } from "./icd";
import type { Icd10, QuyTacAi, Truong } from "./types";
import { khoaDong } from "./goi-y";

/** Phần "đoán" của từng ô eForm: id ô → danh sách phần con (Tai, Mũi...) hoặc [] khi cả ô là đoán */
export type DoanTheoO = Record<string, string[]>;

export const TEN_PHAN_KHAM: Record<string, string> = { tai: "Tai", mui: "Mũi", vom: "Vòm", hong: "Họng" };
const O_KHAM = new Set(["kham_toan_than", "kham_khac", "kham_chuyen_khoa"]);
const DUONG_DAN_KHAM = /^\/phieu_kham\/(kham_toan_than|kham_khac|kham_chuyen_khoa)(?:\/(tai|mui|vom|hong|mo_ta))?$/;
const TRONG: Truong = { value: "", nguon: null };

/**
 * `draft.nguon_ai` của lượt AI → ô eForm có chỗ AI đoán.
 * Khám chuyên khoa là một ô gộp: chỉ liệt kê đúng các phần đoán (Tai, Mũi, Vòm, Họng; phần bác sĩ nói hoặc không ghi thì không tính).
 * Cả ô là đoán khi cả 4 phần đều là đoán hoặc ô mô tả chung là đoán; khám toàn thân và khám khác luôn là cả ô.
 */
export function doanTheoNguonAi(nguonAi: AiOutput["nguon_ai"] | undefined): DoanTheoO {
  const phanDoan = new Map<string, Set<string>>();
  const phanNghe = new Set<string>();
  const caO = new Set<string>();
  for (const muc of nguonAi ?? []) {
    const m = DUONG_DAN_KHAM.exec(muc.field_path);
    if (!m || !O_KHAM.has(m[1])) continue;
    const id = m[1];
    const phan = m[2] && m[2] !== "mo_ta" ? m[2] : null;
    if (muc.nguon === "nghe") { if (phan) phanNghe.add(`${id}/${phan}`); continue; }
    if (phan) phanDoan.set(id, (phanDoan.get(id) ?? new Set()).add(phan));
    else caO.add(id);
  }
  const kq: DoanTheoO = {};
  for (const id of caO) kq[id] = [];
  for (const [id, phan] of phanDoan) {
    if (caO.has(id)) continue;
    const doan = Object.keys(TEN_PHAN_KHAM).filter((khoa) => phan.has(khoa) && !phanNghe.has(`${id}/${khoa}`));
    if (doan.length === 0) continue;
    kq[id] = doan.length === Object.keys(TEN_PHAN_KHAM).length ? [] : doan.map((khoa) => TEN_PHAN_KHAM[khoa]);
  }
  return kq;
}

/** Nhãn ngắn dưới/cạnh ô đoán */
export function nhanDoan(phan: string[]): string {
  return phan.length > 0 ? `AI đoán phần ${phan.join(", ")}, chưa nghe thấy` : "AI đoán, chưa nghe thấy";
}
export const GHI_CHU_DOAN = "AI đoán theo câu bình thường quen dùng, bác sĩ chưa nói tới. Cần xem lại.";

export interface DauVaoApAi {
  base: Encounter;
  set: ClinicalChangeSet;
  nguonAi: AiOutput["nguon_ai"] | undefined;
  /** Ô đang hiện trên phiếu và bản lưu gần nhất (so tham chiếu: khác nhau là bác sĩ đang sửa chưa lưu) */
  hienTai: Record<string, Truong>;
  banLuu: Record<string, Truong>;
  tomTatHienTai: string;
  tomTatBanLuu: string;
  /** Ô do AI điền ở các lần trước (AI được điền lại, khác ô bác sĩ gõ hoặc ô chép từ lần khám cũ) */
  daAiDien: ReadonlySet<string>;
  /** Danh mục ICD10 và quy tắc khớp: để gán mã cho chẩn đoán chính bác sĩ nói (không có thì chẩn đoán chỉ ghi bằng chữ) */
  icd?: { icd10: Icd10[]; quyTac: QuyTacAi };
  /** Dòng chỉ định đang có trên tab Chỉ định: dòng AI không được trùng */
  chiDinhHienTai?: DongChiDinh[];
}

export interface KeHoachApAi {
  /** Mã thay đổi gửi lên server để ghi nhận chấp nhận (giữ bản ghi kiểm duyệt) */
  chapNhanIds: string[];
  /** Thay đổi chưa áp (chỉ định chưa khớp chắc hoặc trùng dòng đã có, ô đã có chữ của bác sĩ): vẫn để bác sĩ quyết định ở mục đề xuất */
  conLai: ClinicalChange[];
  /** Ô bị bỏ qua vì bác sĩ đã có chữ hoặc đang sửa */
  oBoQua: string[];
  /** Ô mới của phiếu, nguồn "xem" (vàng) */
  truongMoi: Record<string, Truong>;
  /** Trong truongMoi, ô là AI đoán */
  doan: DoanTheoO;
  /** Tóm tắt mới, null khi không đổi */
  tomTat: string | null;
  /** Dòng chỉ định khớp danh mục chắc chắn (mã do code gán): thêm thẳng vào tab Chỉ định, nguồn "ai" (tô vàng, chưa duyệt) */
  chiDinhMoi: DongChiDinh[];
}

/** Dựng ô phiếu thử: id quyết định tạm (phải khác nhau), kết quả không ghi đi đâu */
let demTam = 0;
const ctxTam = () => ({ now: "1970-01-01T00:00:00.000Z", doctorId: "tam", newId: () => `tam-${++demTam}` });

function soSanhO(truoc: Record<string, Truong>, sau: Record<string, Truong>): string[] {
  return Object.keys(sau).filter((id) => (sau[id]?.value ?? "") !== (truoc[id]?.value ?? ""));
}

/** Ô trống, hoặc ô AI đã điền ở lần trước mà bác sĩ chưa đụng tới, thì AI được điền lại. */
function aiDuocDien(id: string, v: DauVaoApAi): boolean {
  const hien = v.hienTai[id] ?? TRONG;
  if (hien !== (v.banLuu[id] ?? TRONG) && hien.value !== (v.banLuu[id]?.value ?? "")) return false;
  if (!hien.value.trim()) return true;
  return (hien.nguon === "xem" || hien.nguon === "ai") && v.daAiDien.has(id);
}

/** Thay đổi chỉ định của AI đã khớp danh mục chắc chắn (có mã do code gán, một mã duy nhất) → dòng chỉ định AI; chưa chắc thì null */
function dongChiDinhAi(change: ClinicalChange): DongChiDinh | null {
  const { item } = change.after as unknown as { item: ServiceOrder };
  if (!item?.danh_muc?.code || item.danh_muc.trang_thai !== "khop_mot") return null;
  return {
    id: item.id, ma: item.danh_muc.code, ten: item.danh_muc.display ?? item.noi_dung.ten_dich_vu ?? "",
    vi_tri: item.noi_dung.vi_tri ?? "", ben: item.noi_dung.ben, so_luong: item.noi_dung.so_luong === null ? "" : String(item.noi_dung.so_luong),
    ghi_chu: item.noi_dung.ghi_chu ?? "", nguon: "ai", tu_ai: true, ung_vien: [],
  };
}

export function lapKeHoachApAi(v: DauVaoApAi): KeHoachApAi {
  const truoc = projectEform(v.base).fields;
  const chapNhanIds: string[] = [];
  const conLai: ClinicalChange[] = [];
  const oBoQua = new Set<string>();
  const chiDinhMoi: DongChiDinh[] = [];
  const daCoChiDinh = new Set((v.chiDinhHienTai ?? []).map(khoaDong));
  for (const change of v.set.changes) {
    if (change.field_path.startsWith("/chi_dinh/items/")) {
      const dong = dongChiDinhAi(change);
      if (dong && !daCoChiDinh.has(khoaDong(dong))) { daCoChiDinh.add(khoaDong(dong)); chiDinhMoi.push(dong); chapNhanIds.push(change.id); } else conLai.push(change);
      continue;
    }
    if (change.field_path.startsWith("/chi_dinh/")) { conLai.push(change); continue; }
    if (change.field_path === "/tom_tat") {
      if (v.tomTatHienTai === v.tomTatBanLuu || !v.tomTatHienTai.trim()) chapNhanIds.push(change.id); else conLai.push(change);
      continue;
    }
    const sau = projectEform(applyClinicalChanges(v.base, v.set, [change.id], ctxTam())).fields;
    const oDoi = soSanhO(truoc, sau);
    // Chẩn đoán ban đầu AI lên ô mã hoặc ô chữ: bác sĩ đã nhập một trong hai thì không đè
    if (change.field_path.startsWith("/chan_doan/") && oDoi.includes("mo_ta_ban_dau")) oDoi.push("icd_ban_dau");
    const chan = oDoi.filter((id) => !aiDuocDien(id, v));
    if (chan.length > 0) { conLai.push(change); for (const id of chan) oBoQua.add(id); continue; }
    chapNhanIds.push(change.id);
  }
  const daApDung = applyClinicalChanges(v.base, v.set, chapNhanIds, ctxTam());
  const sau = projectEform(daApDung).fields;
  const truongMoi: Record<string, Truong> = {};
  for (const id of soSanhO(truoc, sau)) if (sau[id].value.trim()) truongMoi[id] = { value: sau[id].value, nguon: "xem" };
  // Chẩn đoán chính khớp chắc một mã ICD thì điền mã (ô chữ để trống như phiếu thật); không chắc thì giữ chữ ở ô "không tìm được mã"
  const chu = truongMoi.mo_ta_ban_dau?.value;
  const icd = chu && v.icd ? icdChacChan(chu, v.icd.icd10, v.icd.quyTac) : null;
  if (icd && !(truongMoi.icd_ban_dau?.value ?? "").trim()) { truongMoi.icd_ban_dau = { value: icd.ma, nguon: "xem" }; delete truongMoi.mo_ta_ban_dau; }
  const doanAi = doanTheoNguonAi(v.nguonAi);
  const doan: DoanTheoO = {};
  for (const id of Object.keys(truongMoi)) if (id in doanAi) doan[id] = doanAi[id];
  const tomTat = daApDung.tom_tat ?? "";
  return { chapNhanIds, conLai, oBoQua: [...oBoQua], truongMoi, doan, tomTat: tomTat !== (v.base.tom_tat ?? "") ? tomTat : null, chiDinhMoi };
}

/** Nhãn đã điền gần nhất của AI trên máy (không phải hồ sơ): ô AI điền và ô đoán, để mở lại phiếu vẫn nhớ ô nào là đoán */
export interface NhoAi { dien: string[]; doan: DoanTheoO }

/** Chỉ giữ ô còn vàng ("xem") trên phiếu: ô đã sửa hoặc đã duyệt không còn là của AI */
export function locNhoAi(nho: NhoAi | null | undefined, fields: Record<string, Truong>): NhoAi {
  const con = (id: string) => fields[id]?.nguon === "xem" && Boolean(fields[id].value.trim());
  return {
    dien: (nho?.dien ?? []).filter(con),
    doan: Object.fromEntries(Object.entries(nho?.doan ?? {}).filter(([id]) => con(id))),
  };
}

/** Đếm cho hộp nhắc In/Hoàn tất: ô còn vàng, trong đó bao nhiêu ô là AI đoán (đoán chỉ tính khi ô còn vàng) */
export function demNhacAi(fields: Record<string, Truong>, doan: DoanTheoO): { chuaXem: string[]; doan: string[] } {
  const chuaXem = Object.keys(fields).filter((id) => fields[id].nguon === "xem");
  // Ô đoán xếp trước để "Xem từng ô" tới ô đoán đầu tiên
  const laDoan = (id: string) => id in doan;
  return { chuaXem: [...chuaXem.filter(laDoan), ...chuaXem.filter((id) => !laDoan(id))], doan: chuaXem.filter(laDoan) };
}
