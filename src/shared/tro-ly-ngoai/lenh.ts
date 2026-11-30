// Trợ lý ở trang ngoài (Lịch khám `/`, màn lượt khám `/luot-kham/...`): hiểu câu bác sĩ gõ theo quy tắc, chạy trên máy.
// Không gọi LLM, không gửi gì ra ngoài. Chỉ trả về việc cần làm; giao diện tự gọi thao tác sẵn có.
import type { ClinicDate, DisplayStatus } from "../clinic/types";
import type { DashboardView } from "../clinic/links";
import { formatClinicDate, shiftClinicDate, weekdayLabel } from "../clinic/format";
import { stripDiacritics } from "../normalize";

/** Trang đang mở bong bóng */
export type TrangTroLy = "lich" | "luot";

/** Một ca trên Lịch khám, đã rút gọn cho bộ hiểu lệnh */
export interface CaTrongLich {
  /** Mã lịch hẹn (appointment.id), dùng để mở màn lượt khám */
  id: string;
  /** Giờ hẹn "HH:MM" theo giờ cơ sở, ví dụ "08:30" */
  gio: string;
  /** Họ tên bệnh nhân, có dấu như hiển thị */
  ten: string;
  /** Mã bệnh nhân (PID) */
  pid: string;
  trangThai: DisplayStatus;
}

export interface NguCanhLenh {
  trang: TrangTroLy;
  /** Ngày thật hôm nay (YYYY-MM-DD, giờ cơ sở) */
  homNay: ClinicDate;
  /** Ngày đang xem trên Lịch khám; ở màn lượt khám là ngày của lượt khám */
  ngayDangXem: ClinicDate;
  /** Các ca có thể mở (lịch trong ngày + ca dở từ ngày trước). Màn lượt khám: mảng rỗng */
  cacCa: CaTrongLich[];
}

export type HanhDong =
  /** Xem Lịch khám của một ngày (ở màn lượt khám thì chuyển về Lịch khám ngày đó) */
  | { loai: "den_ngay"; ngay: ClinicDate }
  | { loai: "doi_kieu_xem"; kieu: DashboardView }
  | { loai: "lam_moi" }
  /** Mở màn lượt khám của ca có mã lịch `id` */
  | { loai: "mo_ca"; id: string }
  /** Màn lượt khám: Tạo phiếu khám ngoại trú (đã có phiếu thì mở phiếu đó) */
  | { loai: "tao_phieu" }
  /** Màn lượt khám: mở phiếu đã có (phiếu mới nhất của lượt) */
  | { loai: "mo_phieu" }
  /** Màn lượt khám: về Lịch khám */
  | { loai: "ve_lich" }
  /** Màn lượt khám: chỉ MỞ hộp xác nhận "Làm lại ca này", không tự làm */
  | { loai: "lam_lai_ca" };

export type KetQuaTroLy =
  /** Hiểu được: giao diện làm `hanhDong`, hiện `loiBao` (một dòng, ví dụ "Mở ca 08:30 · Hoàng Thị Thử") */
  | { loai: "lam"; hanhDong: HanhDong; loiBao: string }
  /** Nhiều ca khớp: giao diện hiện nút chọn từng ca */
  | { loai: "chon_ca"; cacCa: CaTrongLich[]; loiBao: string }
  /** Bác sĩ hỏi "giúp", "làm được gì": giao diện hiện lại danh sách việc làm được */
  | { loai: "giup"; loiBao: string }
  /** Không hiểu hoặc không làm được ở trang này: `goiY` là câu ví dụ gần nhất (bấm được), tối đa 3 */
  | { loai: "khong_hieu"; loiBao: string; goiY: string[] };

export interface HuongDan {
  /** Dòng "Bạn có thể…": mỗi phần tử một việc, ngắn */
  viec: string[];
  /** Câu ví dụ hiện thành chip bấm được (bấm = gửi đúng câu đó) */
  viDu: string[];
}

const HUONG_DAN: Record<TrangTroLy, HuongDan> = {
  lich: {
    viec: ["Mở ca theo giờ, tên hoặc mã bệnh nhân", "Xem lịch ngày khác", "Đổi kiểu xem: danh sách hoặc theo giờ", "Làm mới lịch"],
    viDu: ["mở ca 8h30", "ca tiếp theo", "xem lịch ngày mai", "lịch hôm qua", "xem dạng danh sách", "làm mới"],
  },
  luot: {
    viec: ["Tạo hoặc mở phiếu khám", "Về Lịch khám", "Xem lịch ngày khác", "Làm lại ca này (có hỏi lại trước khi làm)"],
    viDu: ["tạo phiếu", "mở phiếu", "về lịch khám", "làm lại ca này", "xem lịch ngày mai", "xem theo giờ"],
  },
};

/** Câu ví dụ thêm (ngoài `viDu`) để gợi ý khi không hiểu; tất cả đều hiểu được. */
const VI_DU_THEM: Record<TrangTroLy, string[]> = {
  lich: ["mở ca đang khám", "xem lịch thứ 3", "sang ngày 2/12", "xem theo giờ", "lịch hôm nay", "ngày sau"],
  luot: ["tạo phiếu khám", "quay lại", "hôm qua", "danh sách", "làm mới"],
};

/** Việc làm được và câu ví dụ theo trang (viDu: 4–6 câu bấm được, đều hiểu được). */
export function huongDan(trang: TrangTroLy): HuongDan {
  const h = HUONG_DAN[trang];
  return { viec: [...h.viec], viDu: [...h.viDu] };
}

/** Toàn bộ câu ví dụ của trang (viDu + câu thêm), dùng để gợi ý và để kiểm thử. */
export function khoViDu(trang: TrangTroLy): string[] {
  return [...HUONG_DAN[trang].viDu, ...VI_DU_THEM[trang]];
}

// ---------- tiện ích ----------

/** Bỏ dấu, chữ thường, giữ chữ số và / : - (để đọc ngày, giờ, PID), còn lại thành khoảng trắng. */
function chuan(text: string): string {
  return stripDiacritics(text)
    .toLowerCase()
    .replace(/[^a-z0-9/:\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function coCum(t: string, re: string): boolean {
  return new RegExp(`(^| )(${re})( |$)`).test(t);
}

function khongHieu(loiBao: string, nc: NguCanhLenh, cau = ""): KetQuaTroLy {
  return { loai: "khong_hieu", loiBao, goiY: goiY(cau, nc.trang) };
}

function goiY(cau: string, trang: TrangTroLy): string[] {
  const tu = new Set(chuan(cau).split(" ").filter((x) => x.length > 1));
  const kho = khoViDu(trang);
  if (tu.size > 0) {
    const diem = kho.map((v, i) => ({ v, i, d: chuan(v).split(" ").filter((x) => tu.has(x)).length }));
    const tot = diem.filter((x) => x.d > 0).sort((a, b) => b.d - a.d || a.i - b.i);
    if (tot.length > 0) return tot.slice(0, 3).map((x) => x.v);
  }
  return HUONG_DAN[trang].viDu.slice(0, 3);
}

const MA_THU_SO: Record<string, number> = { hai: 2, ba: 3, tu: 4, nam: 5, sau: 6, bay: 7 };

function dungNgay(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const hai = (n: number) => String(n).padStart(2, "0");

/** Năm (năm trước, năm nay, năm sau) làm ngày d/m gần `homNay` nhất; ngày không hợp lệ thì trả năm nay để báo lỗi */
function namGanNhat(d: number, m: number, homNay: ClinicDate, hnY: number): number {
  const goc = Date.parse(`${homNay}T00:00:00Z`);
  let tot = hnY;
  let lech = Infinity;
  for (const y of [hnY - 1, hnY, hnY + 1]) {
    const ngay = dungNgay(y, m, d);
    if (!ngay) continue;
    const x = Math.abs(Date.parse(`${ngay}T00:00:00Z`) - goc);
    if (x < lech) [tot, lech] = [y, x];
  }
  return tot;
}

type KetQuaNgay = { ngay: ClinicDate } | { loi: string } | null;

/** Tìm ngày trong câu đã chuẩn hóa; null = câu không nói về ngày. */
function docNgay(t: string, nc: NguCanhLenh): KetQuaNgay {
  if (coCum(t, "ngay truoc|hom truoc")) return { ngay: shiftClinicDate(nc.ngayDangXem, -1) };
  if (coCum(t, "ngay sau|hom sau")) return { ngay: shiftClinicDate(nc.ngayDangXem, 1) };
  // Chữ lẻ "nay", "mai", "qua", "mốt" chỉ là ngày khi câu đang nói về lịch hoặc chỉ có đúng chữ đó:
  // "làm lại ca này", "chị Mai", "đau quá" không phải câu đổi ngày.
  const le = (tu: string) => t === tu || (coCum(t, "lich|xem|sang") && coCum(t, tu));
  if (coCum(t, "hom nay|hnay") || le("nay")) return { ngay: nc.homNay };
  if (coCum(t, "ngay mai|hom mai") || le("mai")) return { ngay: shiftClinicDate(nc.homNay, 1) };
  if (coCum(t, "hom qua|hqua") || le("qua")) return { ngay: shiftClinicDate(nc.homNay, -1) };
  if (coCum(t, "ngay kia|ngay mot") || le("mot")) return { ngay: shiftClinicDate(nc.homNay, 2) };

  const hnY = Number(nc.homNay.slice(0, 4));
  const dm =
    /(?<![\d/-])(\d{1,2})\s*[/-]\s*(\d{1,2})(?:\s*[/-]\s*(\d{4}|\d{2}))?(?![\d/-])/.exec(t) ??
    /ngay (\d{1,2}) thang (\d{1,2})(?: nam (\d{4}))?/.exec(t);
  if (dm) {
    const d = Number(dm[1]);
    const m = Number(dm[2]);
    // Không ghi năm: lấy năm cho ngày gần hôm nay nhất (cuối tháng 11 gõ "2/1" là tháng 1 năm sau)
    const y = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : namGanNhat(d, m, nc.homNay, hnY);
    const ngay = dungNgay(y, m, d);
    return ngay ? { ngay } : { loi: `Ngày ${hai(d)}/${hai(m)}${dm[3] ? `/${y}` : ""} không có trong lịch.` };
  }

  let dow: number | null = null;
  if (/(^| )(chu nhat|cn)( |$)/.test(t)) dow = 0;
  else {
    const so = /(?:^| )(?:thu ?|t)([2-7])(?: |$)/.exec(t);
    const chu = /(?:^| )thu (hai|ba|tu|nam|sau|bay)(?: |$)/.exec(t);
    if (so) dow = Number(so[1]) - 1;
    else if (chu) dow = MA_THU_SO[chu[1]] - 1;
  }
  if (dow !== null) {
    const [y, m, d] = nc.homNay.split("-").map(Number);
    const homNayDow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    let cach = (dow - homNayDow + 7) % 7;
    if (coCum(t, "tuan sau|tuan toi")) cach += 7;
    else if (coCum(t, "tuan truoc")) cach -= 7;
    return { ngay: shiftClinicDate(nc.homNay, cach) };
  }
  return null;
}

/** Giờ trong câu đã chuẩn hóa: "8h30", "8:30", "8g30", "8 gio 30", "8h", "2h chieu". Trả "HH:MM" hoặc null. */
function docGio(t: string): string | null {
  const m = /(?<![\d:/-])(\d{1,2})\s*(?:gio|g|h|:)(?![a-z])\s*(\d{2})?(?![\d/-])/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const p = m[2] ? Number(m[2]) : 0;
  if (p > 59 || h > 23) return null;
  if (h < 12 && /(^| )(chieu|toi)( |$)/.test(t)) h += 12;
  return `${hai(h)}:${hai(p)}`;
}

function nhanCa(c: CaTrongLich): string {
  return `${c.gio} · ${c.ten}`;
}

function goiYCa(nc: NguCanhLenh): string[] {
  const g = [...new Set(nc.cacCa.map((c) => c.gio))].slice(0, 2).map((x) => `mở ca ${x}`);
  const t = nc.cacCa[0] ? [`mở ${nc.cacCa[0].ten}`] : [];
  const all = [...g, ...t];
  return all.length > 0 ? all : HUONG_DAN.lich.viDu.slice(0, 3);
}

const TU_MO_DAU = new Set(["mo", "vao", "ca", "benh", "nhan", "bn", "bnhan", "kham"]);

function tomTat(cacCa: CaTrongLich[], nhan: string): KetQuaTroLy {
  const [ca] = cacCa;
  return cacCa.length === 1
    ? { loai: "lam", hanhDong: { loai: "mo_ca", id: ca.id }, loiBao: `Mở ca ${nhanCa(ca)}` }
    : { loai: "chon_ca", cacCa, loiBao: `Có ${cacCa.length} ca khớp “${nhan}”, chọn một ca:` };
}

/** Điểm khớp tên: 4 = khớp cả họ tên, 3 = khớp từ cuối, 2 = khớp trọn từ, 0 = không khớp. */
function diemTen(ten: string, truyVan: string): number {
  const tn = chuan(ten).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const tu = tn.split(" ");
  const q = truyVan.split(" ");
  if (tn === truyVan || (q.length >= 2 && ` ${tn} `.includes(` ${truyVan} `))) return 4;
  if (!q.every((x) => tu.includes(x))) return 0;
  return q.length === 1 && tu[tu.length - 1] === q[0] ? 3 : 2;
}

function hieuCa(t: string, nc: NguCanhLenh): KetQuaTroLy {
  const { cacCa } = nc;
  const ngay = formatClinicDate(nc.ngayDangXem);
  if (coCum(t, "dang kham")) {
    const ds = cacCa.filter((c) => c.trangThai === "in_progress");
    if (ds.length > 0) return tomTat(ds, "đang khám");
    return { loai: "khong_hieu", loiBao: `Không có ca nào đang khám trong ngày ${ngay}.`, goiY: goiYCa(nc) };
  }
  if (coCum(t, "tiep theo|ke tiep|ca ke|ke|tiep")) {
    const ds = cacCa.filter((c) => c.trangThai === "scheduled").sort((a, b) => a.gio.localeCompare(b.gio));
    if (ds.length > 0) return tomTat([ds[0]], "tiếp theo");
    return { loai: "khong_hieu", loiBao: `Không còn ca nào đang chờ khám trong ngày ${ngay}.`, goiY: goiYCa(nc) };
  }

  const gio = docGio(t);
  let ds = cacCa;
  let nhan = "";
  if (gio) {
    ds = ds.filter((c) => c.gio === gio);
    nhan = gio;
  }
  const conLai = t
    .replace(/(?<![\d:/-])\d{1,2}\s*(?:gio|g|h|:)(?![a-z])\s*(?:\d{2})?(?![\d/-])/, " ")
    .split(" ")
    .filter(Boolean);
  while (conLai.length > 0 && TU_MO_DAU.has(conLai[0])) conLai.shift();
  const truyVan = conLai.filter((x) => !["chieu", "toi", "sang", "luc", "cua"].includes(x)).join(" ");

  if (truyVan) {
    const pid = ds.filter((c) => c.pid.toLowerCase() === truyVan);
    if (pid.length > 0) return tomTat(pid, truyVan);
    const xep = ds.map((c) => ({ c, d: diemTen(c.ten, truyVan.replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()) })).filter((x) => x.d > 0);
    const max = Math.max(0, ...xep.map((x) => x.d));
    ds = xep.filter((x) => x.d === max).map((x) => x.c);
    nhan = truyVan;
  } else if (!gio) {
    return khongHieu("Chưa rõ ca nào. Nói giờ hoặc tên bệnh nhân.", nc, t);
  }
  if (ds.length === 0) {
    return {
      loai: "khong_hieu",
      loiBao: `Không có ca nào khớp “${nhan}” trong ngày ${ngay}.`,
      goiY: goiYCa(nc),
    };
  }
  return tomTat(ds, nhan);
}

const LOI_SAI_TRANG = {
  lich: {
    tao_phieu: "Tạo phiếu làm ở màn lượt khám: mở một ca trước, ví dụ “mở ca 8h30”.",
    mo_phieu: "Mở phiếu làm ở màn lượt khám: mở một ca trước, ví dụ “mở ca 8h30”.",
    ve_lich: "Bạn đang ở Lịch khám rồi.",
    lam_lai_ca: "Làm lại ca làm ở màn lượt khám: mở một ca trước, ví dụ “mở ca 8h30”.",
  },
  luot: {
    mo_ca: "Mở ca làm ở Lịch khám: nói “về lịch khám” trước rồi chọn ca.",
  },
} as const;

/** Hiểu một câu bác sĩ gõ, theo quy tắc, không gọi LLM. */
export function hieuLenh(cau: string, nc: NguCanhLenh): KetQuaTroLy {
  const goc = cau.trim();
  if (!goc) return khongHieu("Hãy gõ một việc, ví dụ bên dưới.", nc);
  const t = chuan(goc);
  const lam = (hanhDong: HanhDong, loiBao: string): KetQuaTroLy => ({ loai: "lam", hanhDong, loiBao });

  if (goc === "?" || goc === "？" || /^(giup|tro giup|giup do|huong dan|help|lam duoc gi|ban lam duoc gi|co the lam gi)$/.test(t) || coCum(t, "lam duoc gi|huong dan|tro giup")) {
    return { loai: "giup", loiBao: "Mình làm được những việc này:" };
  }

  // Lệnh riêng từng trang
  type LenhTrang = keyof typeof LOI_SAI_TRANG.lich;
  let lt: LenhTrang | null = null;
  if (/^(tao phieu( kham)?( moi| ngoai tru)?|mo phieu kham moi|kham)$/.test(t)) lt = "tao_phieu";
  else if (/^(mo phieu( kham)?( cu| moi nhat)?|tiep tuc( phieu)?|phieu moi nhat)$/.test(t)) lt = "mo_phieu";
  else if (/^((ve|quay lai|tro ve|quay ve)( lich( kham)?)?|thoat)$/.test(t)) lt = "ve_lich";
  else if (/^(lam lai( ca( nay)?)?|reset ca( nay)?)$/.test(t)) lt = "lam_lai_ca";
  if (lt) {
    if (nc.trang === "lich") return khongHieu(LOI_SAI_TRANG.lich[lt], nc, goc);
    if (lt === "lam_lai_ca") return lam({ loai: lt }, "Mở hộp xác nhận “Làm lại ca này”, chưa làm gì.");
    const loiBao = { tao_phieu: "Tạo phiếu khám", mo_phieu: "Mở phiếu khám", ve_lich: "Về Lịch khám" }[lt];
    return lam({ loai: lt }, loiBao);
  }

  if (coCum(t, "lam moi|tai lai|refresh|cap nhat|reload")) return lam({ loai: "lam_moi" }, "Làm mới");
  if (coCum(t, "theo gio")) return lam({ loai: "doi_kieu_xem", kieu: "calendar" }, "Xem lịch theo giờ");
  if (coCum(t, "danh sach|ds")) return lam({ loai: "doi_kieu_xem", kieu: "list" }, "Xem lịch dạng danh sách");

  const dauCa = /^(mo|vao|ca|benh nhan|bn|bnhan) /.test(`${t} `) ;
  const doiTrang = () => khongHieu(LOI_SAI_TRANG.luot.mo_ca, nc, goc);

  if (dauCa) return nc.trang === "luot" ? doiTrang() : hieuCa(t, nc);

  const ngay = docNgay(t, nc);
  if (ngay) {
    if ("loi" in ngay) return khongHieu(ngay.loi, nc, goc);
    return lam({ loai: "den_ngay", ngay: ngay.ngay }, `Xem lịch ${weekdayLabel(ngay.ngay)}, ${formatClinicDate(ngay.ngay)}`);
  }

  const coGio = docGio(t) !== null;
  const laPid = nc.cacCa.some((c) => c.pid.toLowerCase() === t);
  if (coGio || laPid) return nc.trang === "luot" ? doiTrang() : hieuCa(t, nc);

  return khongHieu("Chưa hiểu câu này. Thử một trong các câu sau:", nc, goc);
}
