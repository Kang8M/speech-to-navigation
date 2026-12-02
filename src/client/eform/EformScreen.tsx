"use client";

import { flushSync } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { luuLuotThu } from "@/client/api";
import { approveScopes, decideChanges, docHoSo, luuHoSo, proposeChanges, transitionEncounter, type ClinicalResponse } from "@/client/clinical-api";
import { BanIn, type LoaiBanIn } from "@/client/eform/BanIn";
import { BongBong } from "@/client/eform/BongBong";
import { BaoCaoDialog } from "@/client/eform/BaoCaoDialog";
import { ChiDinhTab } from "@/client/eform/ChiDinhTab";
import { DonThuocTab } from "@/client/eform/DonThuocTab";
import type { EncounterBridge } from "@/client/eform/encounter-bridge";
import { EformContext, MO_PHONG, type EformApi } from "@/client/eform/EformContext";
import { EformForm } from "@/client/eform/EformForm";
import { ArrowLeft, ArrowUp, ChevronDown, CircleHelp, ClipboardCheck, Ellipsis, Lock, Printer, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { DuyetDialog } from "@/client/eform/DuyetDialog";
import { NhacInDialog } from "@/client/eform/NhacInDialog";
import { MenuNho, MUC_MENU } from "@/client/eform/MenuNho";
import { visitHref } from "@/shared/clinic/links";
import { EformHeader } from "@/client/eform/EformHeader";
import { BTN_LUU, BTN_OUTLINE, BTN_PHU, BTN_TRANG, BcytTag, SourceBadge, anchorId } from "@/client/eform/fields";
import { splitCodes } from "@/client/eform/IcdField";
import { RecordingSessions } from "@/client/eform/RecordingSessions";
import { TroLyAi, type KetQuaApAi, type KetQuaApLenh, type TabId } from "@/client/eform/TroLyAi";
import { demNhacAi, doanTheoNguonAi, lapKeHoachApAi, locNhoAi, nhanDoan, type NhoAi } from "@/shared/eform/ap-ket-qua-ai";
import { apKetQuaLenh } from "@/shared/eform/ap-lenh";
import { dongBoChanDoanRaVien } from "@/shared/eform/chan-doan-ra-vien";
import { themChiDinhMacDinh } from "@/shared/eform/chi-dinh-mac-dinh";
import type { DongChiDinh, DongThuoc, KetQuaDien } from "@/shared/eform/dien-phieu";
import { demLuot } from "@/shared/eform/do-luong";
import { canChonLaiThuoc, chuanHoaNguonThuoc, dieuKienIn, duyetMoiNhat, duyetPhieuMoiNhat, loiDonThuoc, phanDuyetKhiIn, phieuDaDuyetDu } from "@/shared/eform/don-thuoc";
import type { LenhDien } from "@/shared/eform/lenh-nhanh";
import { doiNguonKhiLuu } from "@/shared/eform/nguon-mau";
import { ghepGoiY } from "@/shared/eform/thoi-quen";
import { demChiDinhAiChuaXem, demThoiQuenChuaXem, demThuocAiChuaXem, soanDongThuocTuAi, tuDienThoiQuen } from "@/shared/eform/ai-don-thuoc";
import { khoaDong } from "@/shared/eform/goi-y";
import type { EformData, KichBan, Nguon, Truong } from "@/shared/eform/types";
import { approvalState, requiredApprovalScopes, type ApprovalScope } from "@/shared/clinical/approvals";
import { projectEform } from "@/shared/clinical/eform";
import type { Encounter } from "@/shared/clinical/types";
import type { ClinicalExtraction } from "@/shared/clinical/api";
import type { InputMode } from "@/shared/metrics";

const TRANG_THAI_NOI_SOI = "Chờ KQ CLS";
const TRANG_THAI_DANG_KHAM = "Đang khám";
/** Trạng thái này khóa phiếu (chỉ đọc). Chỉ vào được qua nút Hoàn tất lượt khám, sau khi các phần cần duyệt đều đã duyệt */
const TRANG_THAI_HOAN_THANH = "Hoàn thành khám";
const KHONG_CHI_DINH: DongChiDinh[] = [];
const KHONG_THUOC: DongThuoc[] = [];
const EMPTY: Truong = { value: "", nguon: null };
const khoaNhoAi = (hoSoId: string) => `phieu-ai-nho:${hoSoId}`;
/** Cờ trên máy: lượt khám này đã tự điền thói quen một lần (không điền lại dòng bác sĩ đã xoá) */
const khoaThoiQuen = (hoSoId: string) => `phieu-thoi-quen:${hoSoId}`;
/** Các ô chính để biết phiếu còn trống (tự mở bong bóng) */
const O_CHINH = ["ly_do", "benh_su", "kham_toan_than", "kham_chuyen_khoa", "icd_ban_dau", "icd_ra_vien"];
/** Chiều cao header và thanh dưới đáy (màn rộng), để cột Trợ lý AI ghim vừa khoảng giữa */
/** Chiều cao thanh đáy (một hàng nút) để bong bóng Trợ lý nằm trên nó */
const KHUNG = { "--cao-dau": "4.75rem", "--cao-day": "3rem" } as CSSProperties;
const NUT_ICON = "rounded p-1.5 text-ef-phu hover:bg-ef-nen hover:text-ef-dam focus-visible:outline-2 focus-visible:outline-ef-xanh";

const TABS: { id: TabId; nhan: string }[] = [
  { id: "phieu", nhan: "Phiếu khám" },
  { id: "chi_dinh", nhan: "Chỉ định dịch vụ" },
  { id: "don_thuoc", nhan: "Đơn thuốc" },
];

type TrangThai = ReturnType<typeof projectEform>["trangThai"];

function scopeLabel(record: Encounter, scope: ApprovalScope): string {
  if (scope === "initial_note") return "Phiếu khám ban đầu";
  if (scope === "conclusion") return "Kết luận";
  if (scope === "summary") return "Tóm tắt buổi khám";
  if (scope === "prescription") return "Đơn thuốc";
  const item = record.chi_dinh.items.find((row) => `service_order:${row.id}` === scope);
  return `Chỉ định: ${item?.danh_muc.display || item?.noi_dung.ten_dich_vu || "dịch vụ"}`;
}

/** Số dòng chỉ định, thuốc AI đã thêm và số dòng khớp chắc danh mục lúc thêm (chỉ còn dùng cho trang trình diễn) */
interface DongAi {
  tong: number;
  khop: number;
}

/** Một lượt thử: từ lúc phiếu mở ra ở trạng thái Đang khám (hoặc, nếu phiếu mở ở trạng thái khác, từ lúc bắt đầu nói, gõ, nạp câu mẫu) đến lần bấm Lưu đầu tiên */
interface Luot {
  batDau: number | null;
  kieuNhap: InputMode;
  tuCaMau: boolean;
  provider: string;
  /** Phiếu mẫu đã gọi gần nhất trong lượt */
  mauId: string | null;
  /** Đã ghi số đo; muốn thử lượt mới thì tải lại trang */
  daGhi: boolean;
}

function initFields(values: Record<string, string>): Record<string, Truong> {
  return Object.fromEntries(
    Object.entries(values).map(([id, value]) => [id, { value, nguon: value ? ("cu" as const) : null }]),
  );
}

/** Sửa tay vào dữ liệu cũ hoặc phần AI thêm thì chuyển thành "Đã sửa" */
function afterEdit(nguon: Nguon | null | undefined): Nguon {
  return nguon === "cu" || nguon === "ai" || nguon === "xem" || nguon === "sua" ? "sua" : "bs";
}

/** Dòng dưới tiêu đề bản in: loại bản duyệt, phiên bản hồ sơ, giờ duyệt (giờ Việt Nam) */
function banDuyet(nhan: string, revision: number, luc?: string): string {
  return `${nhan} · phiên bản hồ sơ ${revision}${luc ? ` · duyệt lúc ${new Date(luc).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` : ""}`;
}

/** Nhãn ô trên phiếu đang hiện (đọc từ ô nhập hoặc tiêu đề nhóm); null khi ô không có trên màn (đang ở tab khác) */
function nhanOTrenPhieu(id: string): string | null {
  const el = document.getElementById(anchorId(id));
  if (!el) return null;
  return el.querySelector("textarea, select, input")?.getAttribute("aria-label") ?? el.querySelector("legend")?.textContent?.trim() ?? null;
}

function nowText(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/**
 * Trạng thái lúc mở phiếu. Trang /trinh-dien truyền kichBan: kiểu 1 mở ra đã có nháp AI (server đổ sẵn),
 * kiểu 2 và 3 đã chọn sẵn chẩn đoán; kiểu 2 mở thẳng tab Đơn thuốc.
 */
function trangThaiDau(data: EformData, kichBan?: KichBan) {
  const fields = initFields(data.ca.gia_tri);
  const td = data.trinhDien;
  if (td && (kichBan === 2 || kichBan === 3)) {
    // Có mã thì ô ghi chẩn đoán bằng chữ để trống, như phiếu thật
    fields.icd_ra_vien = { value: td.icd, nguon: "bs" };
  }
  if (td && kichBan === 1) {
    const kq = { ...td.phieuMau, donThuoc: [] };
    const them = [...kq.chiDinh, ...kq.donThuoc];
    return {
      fields: { ...fields, ...kq.truong },
      chiDinh: kq.chiDinh,
      donThuoc: kq.donThuoc,
      ketQua: kq,
      dongAi: { tong: them.length, khop: them.filter((row) => row.nguon === "ai").length },
      tab: "phieu" as TabId,
    };
  }
  return { fields, chiDinh: KHONG_CHI_DINH, donThuoc: KHONG_THUOC, ketQua: null, dongAi: { tong: 0, khop: 0 }, tab: "phieu" as TabId };
}

/** Bác sĩ đã nhận gợi ý Tab bấy nhiêu lần thì thôi hiện dòng nhắc phím Tab, Esc dưới ô */
const NHAN_DE_QUEN = 2;

/**
 * Màn phiếu khám. Trong một lượt khám thật, `bridge` do EncounterWorkspace cấp: hồ sơ, phiên bản và điều phối ghi âm đều ở đó.
 * Không có `bridge` (trang /trinh-dien) thì màn chỉ để trình diễn, không ghi hồ sơ.
 */
export function EformScreen({ data, kichBan, bridge }: { data: EformData; kichBan?: KichBan; bridge?: EncounterBridge }) {
  const [dau] = useState(() => trangThaiDau(data, kichBan));
  const record = bridge?.response.record ?? null;
  const clinical = record ? { id: record.id, revision: record.revision } : null;
  const [clinicalError, setClinicalError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const saveLock = useRef(false);
  /** Số lần Lưu thành công: sau khi Lưu, dòng thuốc/chỉ định vừa áp không còn là chính các đối tượng cũ nên không gỡ được bằng Hoàn tác */
  const luotLuu = useRef(0);
  /** Dòng khám mặc định đã thêm vào phiếu nhưng bác sĩ chưa Lưu lần nào (để lần nạp lại do AI không làm mất dòng này) */
  const macDinhChuaLuu = useRef(false);
  const [summary, setSummary] = useState("");
  const [lastExtraction, setLastExtraction] = useState<ClinicalExtraction | null>(null);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [scopesChosen, setScopesChosen] = useState<ApprovalScope[]>([]);
  const [clinicalInfo, setClinicalInfo] = useState("");
  const [noServices, setNoServices] = useState(false);
  const [fields, setFields] = useState(dau.fields);
  const [chiDinh, setChiDinh] = useState(dau.chiDinh);
  const [donThuoc, setDonThuocRaw] = useState(dau.donThuoc);
  const [khongKeDon, setKhongKeDon] = useState(false);
  const setDonThuoc = (rows: DongThuoc[]) => { setDonThuocRaw(rows); if (rows.length > 0) setKhongKeDon(false); };
  // Dữ liệu lúc Lưu gần nhất (ban đầu là lúc mở phiếu); khác tham chiếu nghĩa là có thay đổi chưa Lưu
  const [banLuu, setBanLuu] = useState(() => ({ fields, chiDinh, donThuoc, khongKeDon: false, trangThai: data.ca.trang_thai, summary: "", noServices: false, clinicalInfo: "" }));
  const [ketQua, setKetQua] = useState<KetQuaDien | null>(dau.ketQua);
  /** Ô do AI điền thẳng (được AI điền lại) và ô AI đoán. Nhớ trên máy theo hồ sơ để mở lại phiếu chưa duyệt vẫn thấy ô đoán */
  const [nhoAi, setNhoAi] = useState<NhoAi>({ dien: [], doan: {} });
  const nhoAiRef = useRef(nhoAi);
  const luuNhoAi = useCallback((next: NhoAi, hoSoId: string | undefined) => {
    nhoAiRef.current = next;
    setNhoAi(next);
    try { if (hoSoId) localStorage.setItem(khoaNhoAi(hoSoId), JSON.stringify(next)); } catch { /* trình duyệt chặn lưu thì chỉ mất nhãn đoán khi mở lại */ }
  }, []);
  /** Ô do phiếu mẫu điền, chưa Lưu (để phân biệt với dữ liệu cũ thật cũng mang nguồn "cu"); lúc Lưu đổi thành bác sĩ nhập */
  const [oTuMau, setOTuMau] = useState<ReadonlySet<string>>(() => new Set());
  /** Chữ ô Lệnh nhanh chép xuống ô Nội dung buổi khám của Trợ lý */
  const [dongAi, setDongAi] = useState<DongAi>(dau.dongAi);
  const [luot, setLuot] = useState<Luot>({
    batDau: null,
    kieuNhap: "go",
    tuCaMau: false,
    provider: data.provider,
    mauId: null,
    daGhi: false,
  });
  const [tab, setTab] = useState<TabId>(dau.tab);
  const [trangThai, setTrangThai] = useState(data.ca.trang_thai);
  const [lastEdit, setLastEdit] = useState(data.ca.chinh_sua_cuoi);
  // Mốc bấm giờ lượt thử: lúc phiếu mở ra ở trạng thái Đang khám (sẵn sàng nhập), không đợi ký tự đầu tiên. Phiếu không ở Đang khám thì chưa tính;
  // chuyển về Đang khám mới bắt đầu tính, còn chưa thì dùng lúc gõ chữ đầu như cũ (`luot.batDau`). Dùng ref nên không gây vẽ lại.
  const moPhieuLuc = useRef<number | null>(null);
  useEffect(() => {
    if (trangThai === TRANG_THAI_DANG_KHAM && moPhieuLuc.current === null) moPhieuLuc.current = Date.now();
  }, [trangThai]);
  const [expanded, setExpanded] = useState(false);
  const [loaiIn, setLoaiIn] = useState<LoaiBanIn>("phieu-kham");
  const [showReport, setShowReport] = useState(false);
  const [showDuyet, setShowDuyet] = useState(false);
  /** Hộp nhắc còn ô AI điền chưa xem, mở khi bấm In hoặc chọn Hoàn tất (G1.8) */
  const [nhacIn, setNhacIn] = useState<{ viec: LoaiBanIn | "hoan-tat"; nhan: string[] } | null>(null);
  const router = useRouter();
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hydrated = useRef(false);
  // Gợi ý chữ mờ (Tab): tắt đi để đo lượt đối chứng không có gợi ý. Bộ đếm để trong ref, không cần vẽ lại
  const [tabBat, setTabBat] = useState(true);
  const demTab = useRef({ hien: new Set<string>(), nhan: [] as { id: string; cau: string }[], kyTuGoiY: 0, kyTuGo: 0 });
  const [daQuenTab, setDaQuenTab] = useState(false);
  /** Số lần bấm chuột trên màn hình từ lúc mở phiếu */
  const soLanBam = useRef(0);
  /** Số đo ô lệnh nhanh: số lần dùng và các ô đã điền/đổi (chỉ id ô, không giữ chữ) */
  const demLenh = useRef({ soLan: 0, oDoi: new Set<string>() });

  const notify = useCallback((message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3500);
  }, []);

  /** Đặt lại toàn bộ phiếu theo bản hồ sơ từ server (lúc mở, sau khi duyệt, đổi trạng thái hoặc quyết định đề xuất AI). */
  const applyLoaded = useCallback((response: ClinicalResponse) => {
    setFields(response.snapshot.fields);
    setSummary(response.record.tom_tat ?? "");
    setLastExtraction(response.latest_ai ?? null);
    setReviewConfirmed(false);
    setScopesChosen([]);
    setNoServices(response.record.chi_dinh.de_cap === "khong_chi_dinh");
    setClinicalInfo(response.snapshot.chiDinhLyDo ?? "");
    // Phiếu mới (bản hồ sơ 1, hoặc đã thêm mà chưa Lưu lần nào) có sẵn dịch vụ khám mặc định; phiếu đã lưu giữ nguyên
    const phieuMoi = response.record.revision <= 1 || macDinhChuaLuu.current;
    const dongChiDinh = phieuMoi ? themChiDinhMacDinh(response.snapshot.chiDinh, data.danhMuc.dichVu) : response.snapshot.chiDinh;
    macDinhChuaLuu.current = phieuMoi;
    setChiDinh(dongChiDinh);
    setDonThuocRaw(response.snapshot.donThuoc ?? []);
    setKhongKeDon(response.snapshot.donThuocDeCap === "khong_ke_don");
    setTrangThai(response.snapshot.trangThai);
    setBanLuu({ fields: response.snapshot.fields, chiDinh: dongChiDinh, donThuoc: response.snapshot.donThuoc ?? [], khongKeDon: response.snapshot.donThuocDeCap === "khong_ke_don", trangThai: response.snapshot.trangThai, summary: response.record.tom_tat ?? "", noServices: response.record.chi_dinh.de_cap === "khong_chi_dinh", clinicalInfo: response.snapshot.chiDinhLyDo ?? "" });
    setKetQua(null);
    let nho: NhoAi | null = null;
    try { nho = JSON.parse(localStorage.getItem(khoaNhoAi(response.record.id)) ?? "null") as NhoAi | null; } catch { nho = null; }
    // Ô AI đoán lấy từ lượt AI đã lưu trên hồ sơ (nguon_ai của latest_ai), nên mở lại ở máy khác hay xoá bộ nhớ trình duyệt vẫn thấy; localStorage chỉ là bộ nhớ đệm
    const doanTuHoSo = doanTheoNguonAi(response.latest_ai?.draft.nguon_ai);
    // Hồ sơ thắng bộ nhớ đệm: nhãn cũ trong localStorage (vd "cả ô" lưu trước khi tách theo phần) không được đè nhãn tính từ lượt AI mới nhất
    luuNhoAi(locNhoAi({ dien: nho?.dien ?? [], doan: { ...(nho?.doan ?? {}), ...doanTuHoSo } }, response.snapshot.fields), response.record.id);
    setOTuMau(new Set());
    setDongAi({ tong: 0, khop: 0 });
    setLastEdit({ nguoi: response.record.audit.updated_by, luc: new Date(response.record.audit.updated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) });
    setClinicalError("");
  }, [data.danhMuc.dichVu, luuNhoAi]);

  // Lúc mở lượt khám: đổ hồ sơ server vào phiếu một lần. Sau đó phiếu là của bác sĩ; ghi âm làm đổi phiên bản hồ sơ nhưng không đè các ô đang sửa.
  useEffect(() => {
    if (!bridge || hydrated.current) return;
    hydrated.current = true;
    applyLoaded(bridge.response);
  }, [bridge, applyLoaded]);

  const finish = (response: ClinicalResponse) => {
    bridge?.publish(response);
    applyLoaded(response);
  };

  const reloadSaved = async () => {
    if (!clinical || loadingRecord || saving) return;
    setLoadingRecord(true);
    try { finish(await docHoSo(clinical.id)); }
    catch (error) { setClinicalError(error instanceof Error ? error.message : "Không đọc được hồ sơ."); }
    finally { setLoadingRecord(false); }
  };

  /** Ô có chỗ máy đoán: id → câu nhắc nhỏ dưới ô (chỉ hiện khi ô còn vàng: sửa ô, Lưu hoặc Hoàn tác thì mất) */
  const [canhBao, setCanhBao] = useState<Record<string, string>>({});
  const api = useMemo<EformApi>(
    () => ({
      data,
      notify,
      canhBao: (id) => (fields[id]?.nguon === "xem" ? canhBao[id] : undefined),
      doan: (id) => (fields[id]?.nguon === "xem" && id in nhoAi.doan ? nhanDoan(nhoAi.doan[id]) : undefined),
      get: (id) => fields[id] ?? EMPTY,
      edit: (id, value) =>
        setFields((prev) => dongBoChanDoanRaVien(prev, { ...prev, [id]: { value, nguon: afterEdit(prev[id]?.nguon) } })),
      put: (id, value, nguon) => setFields((prev) => dongBoChanDoanRaVien(prev, { ...prev, [id]: { value, nguon } })),
      append: (id, text, nguon) =>
        setFields((prev) => {
          const current = prev[id]?.value ?? "";
          return {
            ...prev,
            [id]: { value: current ? `${current}\n${text}` : text, nguon: nguon ?? afterEdit(prev[id]?.nguon) },
          };
        }),
      goiYTab: {
        bat: tabBat,
        daQuen: daQuenTab,
        daHien: (khoa) => demTab.current.hien.add(khoa),
        daNhan: (id, cau, soKyTu) => {
          demTab.current.nhan.push({ id, cau });
          demTab.current.kyTuGoiY += Math.max(0, soKyTu);
          if (demTab.current.nhan.length >= NHAN_DE_QUEN) setDaQuenTab(true);
        },
        daGo: (soKyTu) => {
          demTab.current.kyTuGo += soKyTu;
          // Gõ vào ô phiếu cũng là bắt đầu lượt, để đo được cả lượt không gọi AI
          setLuot((prev) => (prev.daGhi || prev.batDau !== null ? prev : { ...prev, batDau: Date.now() }));
        },
      },
    }),
    [data, fields, notify, tabBat, daQuenTab, canhBao, nhoAi.doan],
  );

  const goTo = (id: string) => {
    setTab("phieu");
    // Đợi tab phiếu khám hiện ra rồi mới cuộn và đặt con trỏ vào ô
    setTimeout(() => {
      const el = document.getElementById(anchorId(id));
      // Ô nằm trong mục đang thu thì mở mục đó trước khi cuộn và đặt con trỏ
      // flushSync: bỏ `hidden` ngay, nếu không scrollIntoView/focus chạy khi mục còn ẩn
      const nutMo = el?.closest("section")?.querySelector<HTMLButtonElement>(":scope > h2 > button[aria-expanded=false]");
      if (nutMo) flushSync(() => nutMo.click());
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.querySelector<HTMLElement>("textarea, select, input")?.focus({ preventScroll: true });
    }, 50);
  };

  const chuaLuu = fields !== banLuu.fields || chiDinh !== banLuu.chiDinh || donThuoc !== banLuu.donThuoc || khongKeDon !== banLuu.khongKeDon || trangThai !== banLuu.trangThai || summary !== banLuu.summary || noServices !== banLuu.noServices || clinicalInfo !== banLuu.clinicalInfo;
  const bridgeSetDirty = bridge?.setDirty;
  useEffect(() => { bridgeSetDirty?.(chuaLuu); }, [chuaLuu, bridgeSetDirty]);
  const khoa = trangThai === TRANG_THAI_HOAN_THANH || record?.status === "hoan_thanh_kham";

  const required = record ? requiredApprovalScopes(record) : [];
  const duyet = record ? required.map((scope) => ({ scope, state: approvalState(record, scope) })) : [];
  const duyetDu = duyet.length > 0 && duyet.every((item) => item.state === "current");
  const inDuoc = record && !chuaLuu ? record : null;
  const banInSnapshot = useMemo(() => (inDuoc ? projectEform(inDuoc) : null), [inDuoc]);
  const dkIn = record ? dieuKienIn(record, chuaLuu) : null;
  const choIn = (loai: LoaiBanIn) => (loai === "phieu-kham" ? dkIn?.phieu : dkIn?.don)?.ok === true;
  /** Ô AI điền mà bác sĩ chưa xem (sau Lưu vẫn giữ "xem" tới khi duyệt) và thuốc chưa chọn đúng danh mục */
  // Ô AI đoán xếp trước: "Xem từng ô" tới ô đoán đầu tiên
  const nhacAi = demNhacAi(fields, nhoAi.doan);
  const oChuaXem = nhacAi.chuaXem;
  const coIcd = ["icd_ban_dau", "icd_ra_vien"].some((id) => splitCodes(fields[id]?.value ?? "").length > 0);
  const loiDon = loiDonThuoc(donThuoc, data.canhBao, coIcd);
  const loiDonKhi = (viec: LoaiBanIn | "hoan-tat") => (viec === "phieu-kham" ? [] : loiDon);
  // Dòng thuốc AI soạn chưa xem: nhắc khi In đơn hoặc Hoàn tất, như ô AI ở Phiếu khám
  const thuocAiChuaXem = demThuocAiChuaXem(donThuoc);
  const thuocAiKhi = (viec: LoaiBanIn | "hoan-tat") => (viec === "phieu-kham" ? [] : thuocAiChuaXem);
  // Thuốc và chỉ định tự điền theo thói quen mà chưa xem: nhắc như dòng AI (thuốc khi In đơn/Hoàn tất, chỉ định mọi lúc)
  const thoiQuenThuoc = demThoiQuenChuaXem(donThuoc);
  const thoiQuenChiDinh = demThoiQuenChuaXem(chiDinh);
  // Dòng chỉ định AI soạn từ lời bác sĩ mà chưa xem: nhắc mọi lúc (chỉ định in cả trên phiếu khám)
  const chiDinhAiChuaXem = demChiDinhAiChuaXem(chiDinh);
  const thoiQuenKhi = (viec: LoaiBanIn | "hoan-tat") => [...(viec === "phieu-kham" ? [] : thoiQuenThuoc.map((row) => `Thuốc tự điền theo thói quen, cần xem: ${row.ten}`)), ...thoiQuenChiDinh.map((row) => `Chỉ định tự điền theo thói quen, cần xem: ${row.ten}`), ...chiDinhAiChuaXem.map((row) => `Chỉ định AI soạn: ${row.ten}`)];
  const canNhac = (viec: LoaiBanIn | "hoan-tat") => oChuaXem.length > 0 || loiDonKhi(viec).length > 0 || thuocAiKhi(viec).length > 0 || thoiQuenKhi(viec).length > 0;
  const moNhac = (viec: LoaiBanIn | "hoan-tat") =>
    setNhacIn({
      viec,
      nhan: [...oChuaXem.map(nhanOTrenPhieu).filter((nhan): nhan is string => Boolean(nhan)), ...thuocAiKhi(viec).map((row) => `Thuốc AI soạn: ${row.ten}`), ...thoiQuenKhi(viec)],
    });

  /**
   * Bấm In là bác sĩ đã xem (G1.8, 30/11): ghi nhận duyệt ngầm các phần đủ điều kiện, phần còn thiếu bỏ qua, rồi in.
   * Ghi nhận lỗi thì vẫn in (bản in ghi phiên bản hồ sơ, không ghi "đã duyệt").
   */
  const inNgay = async (loai: LoaiBanIn) => {
    if (!choIn(loai)) return;
    if (saving || loadingRecord) { notify("Đang lưu, thử lại sau giây lát."); return; }
    if (bridge && !khoa) {
      const current = bridge.latest().record;
      const scopes = phanDuyetKhiIn(current, loai);
      if (scopes.length > 0) {
        setSaving(true);
        try {
          const response = await approveScopes({ id: current.id, expected_revision: current.revision, scopes, acknowledged_issues: true, bo_qua_phan_chua_du: true });
          flushSync(() => finish(response));
        } catch (error) {
          notify(error instanceof Error ? `Chưa ghi nhận được duyệt (${error.message}). Vẫn in bản đã lưu.` : "Chưa ghi nhận được duyệt. Vẫn in bản đã lưu.");
        } finally { setSaving(false); }
      }
    }
    flushSync(() => setLoaiIn(loai));
    window.print();
  };
  const inBan = (loai: LoaiBanIn) => {
    if (!choIn(loai)) return;
    if (canNhac(loai)) { moNhac(loai); return; }
    void inNgay(loai);
  };
  const printApi = useMemo<EformApi>(() => (banInSnapshot ? { ...api, get: (id) => banInSnapshot.fields[id] ?? EMPTY } : api), [api, banInSnapshot]);

  /** Thao tác ghi lên server: chạy một lần, cập nhật phiên bản hồ sơ và đổ lại phiếu theo kết quả. */
  const runAction = async (fallback: string, action: (current: Encounter) => Promise<ClinicalResponse>, done: string) => {
    if (!bridge || saving || loadingRecord) return;
    setSaving(true); setClinicalError("");
    try {
      finish(await action(bridge.latest().record));
      notify(done);
    } catch (error) { setClinicalError(error instanceof Error ? error.message : fallback); }
    finally { setSaving(false); }
  };

  const approveChosen = () => {
    if (chuaLuu || !reviewConfirmed || scopesChosen.length === 0) return;
    void runAction("Không duyệt được hồ sơ.", (current) => approveScopes({ id: current.id, expected_revision: current.revision, scopes: scopesChosen, acknowledged_issues: true }), "Bác sĩ đã duyệt các phần đã chọn. Các phần chưa chọn vẫn là bản nháp.");
  };

  const transition = (action: "wait" | "resume" | "complete") => {
    if (chuaLuu) { notify("Phiếu còn thay đổi chưa Lưu. Bấm Lưu trước khi đổi trạng thái lượt khám."); return; }
    if (bridge?.recordingActive) { notify("Hãy dừng ghi âm trước khi đổi trạng thái lượt khám."); return; }
    if (action === "resume" && fields.chuyen_noi_soi?.value) {
      api.put("chuyen_noi_soi", "", null);
      notify("Đã xóa mục chuyển nội soi vì lượt khám không còn chờ kết quả. Bấm Lưu rồi chọn Tiếp tục khám.");
      return;
    }
    const done = { wait: "Lượt khám chuyển sang chờ kết quả. Có thể chuyển sang bệnh nhân khác.", resume: "Đã tiếp tục khám.", complete: "Đã hoàn tất lượt khám." }[action];
    void runAction("Không đổi được trạng thái lượt khám.", async (current) => {
      // Hoàn tất cần duyệt đủ: không còn bước Duyệt riêng nên duyệt các phần còn thiếu ngay tại đây (báo lỗi rõ nếu phần nào chưa đủ điều kiện)
      const scopes = action === "complete" ? phanDuyetKhiIn(current, "hoan-tat") : [];
      if (scopes.length > 0) {
        const approved = await approveScopes({ id: current.id, expected_revision: current.revision, scopes, acknowledged_issues: true });
        finish(approved);
        current = approved.record;
      }
      return transitionEncounter({ id: current.id, expected_revision: current.revision, action });
    }, done);
  };

  const changeStatus = (next: string) => {
    if (next === TRANG_THAI_HOAN_THANH) {
      if (!bridge) return;
      if (!chuaLuu && canNhac("hoan-tat")) { moNhac("hoan-tat"); return; }
      transition("complete");
      return;
    }
    if (next === TRANG_THAI_NOI_SOI) { if (bridge) transition("wait"); return; }
    if (next === TRANG_THAI_DANG_KHAM && bridge && (record?.status === "cho_kq_cls" || record?.status === "hoan_thanh_kham")) { transition("resume"); return; }
    setTrangThai(next);
    if (fields.chuyen_noi_soi?.value) api.put("chuyen_noi_soi", "", null);
  };

  // Hai trạng thái rủi ro (dễ bấm nhầm) tách nhóm cuối và hỏi lại trước khi đổi.
  const TRANG_THAI_RUI_RO = ["Chuyển cấp cứu", "Không khám"];
  const trangThaiThuong = data.tuyChon.trang_thai.filter((item) => !TRANG_THAI_RUI_RO.includes(item));
  const trangThaiRuiRo = data.tuyChon.trang_thai.filter((item) => TRANG_THAI_RUI_RO.includes(item));
  const chonTrangThai = (next: string) => {
    if (next === trangThai) return;
    if (TRANG_THAI_RUI_RO.includes(next) && !window.confirm(`Chuyển trạng thái sang "${next}"?`)) return;
    changeStatus(next);
  };
  const nutTrangThai = (item: string) => (
    <button
      key={item}
      type="button"
      aria-pressed={trangThai === item}
      disabled={saving || loadingRecord}
      onClick={() => chonTrangThai(item)}
      className={`rounded-full border border-white px-3 py-1 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50 ${trangThai === item ? "border-emr-luu bg-emr-luu text-emr-luu-chu" : "bg-transparent text-white hover:bg-white/15"}`}
    >
      {item}
    </button>
  );

  const conXem =
    Object.values(fields).filter((f) => f.nguon === "xem").length +
    chiDinh.filter((row) => row.nguon === "xem").length +
    donThuoc.filter(canChonLaiThuoc).length;

  const batDauNhap = (kieuNhap: InputMode, tuCaMau: boolean) =>
    setLuot((prev) =>
      prev.daGhi
        ? prev
        : {
            ...prev,
            batDau: prev.batDau ?? Date.now(),
            kieuNhap: prev.kieuNhap === "noi" ? "noi" : kieuNhap,
            tuCaMau: prev.tuCaMau || tuCaMau,
          },
    );

  /** Gỡ dòng chỉ định/thuốc vừa hoàn tác khỏi số đo lượt thử (ketQua), để số đo đúng với phiếu */
  const goKhoiKetQua = (chi: DongChiDinh[], thuoc: DongThuoc[]) => setKetQua((prev) => {
    if (!prev || chi.length + thuoc.length === 0) return prev;
    const kc = new Set(chi.map(khoaDong));
    const kt = new Set(thuoc.map(khoaDong));
    return { ...prev, chiDinh: prev.chiDinh.filter((row) => !kc.has(khoaDong(row))), donThuoc: prev.donThuoc.filter((row) => !kt.has(khoaDong(row))) };
  });

  /** Ô Trợ lý: áp mẫu và gõ tắt vào phiếu ngay trên máy, trả số đếm cho dòng kết quả và cách hoàn tác */
  const apLenh = (kq: LenhDien): KetQuaApLenh => {
    const r = apKetQuaLenh(kq, data, api.get, chiDinh, donThuoc);
    const daDoi = Object.keys(r.truong);
    // Giá trị trước khi điền, để Hoàn tác trả đúng các ô vừa đổi (ô bác sĩ đã sửa tiếp sau đó thì giữ)
    const truocTruong = Object.fromEntries(daDoi.map((id) => [id, fields[id] ?? EMPTY]));
    const truocMau = new Set(daDoi.filter((id) => oTuMau.has(id)));
    const truocKhongKeDon = khongKeDon;
    const truocCanhBao = canhBao;
    const luotLuuLuc = luotLuu.current;
    if (daDoi.length > 0) {
      setCanhBao((prev) => {
        const moi = { ...prev };
        for (const id of daDoi) {
          if (r.doan[id]) moi[id] = `Máy đoán: ${r.doan[id].join("; ")}. Xem lại.`;
          else delete moi[id];
        }
        return moi;
      });
    }
    if (daDoi.length > 0) setFields((prev) => ({ ...prev, ...r.truong }));
    // Ô mẫu/gõ tắt vừa điền không còn là chữ AI: bỏ khỏi danh sách ô AI và ô đoán
    if (daDoi.some((id) => nhoAiRef.current.dien.includes(id) || id in nhoAiRef.current.doan)) {
      luuNhoAi({ dien: nhoAiRef.current.dien.filter((id) => !daDoi.includes(id)), doan: Object.fromEntries(Object.entries(nhoAiRef.current.doan).filter(([id]) => !daDoi.includes(id))) }, clinical?.id);
    }
    if (r.chiDinhThem.length > 0) setChiDinh((prev) => [...prev, ...r.chiDinhThem]);
    if (r.thuocThem.length > 0) setDonThuoc([...donThuoc, ...r.thuocThem]);
    // Ô gõ tắt vừa thay chữ mẫu là chữ bác sĩ, không còn tính là do mẫu điền
    if (daDoi.length > 0) {
      setOTuMau((prev) => {
        const moi = new Set([...prev].filter((id) => !r.truong[id]));
        for (const id of r.oTuMau) moi.add(id);
        return moi;
      });
    }
    // Số đo lượt thử: ô do mẫu, gõ tắt điền không tính là AI điền hay bác sĩ sửa (daDien rỗng); ketQua chỉ để lượt có mẫu vẫn được ghi
    const them = r.ketQua;
    if (them) setKetQua((prev) => prev ?? { ...them, daDien: [] });
    if (daDoi.length > 0 || r.chiDinhThem.length > 0 || r.thuocThem.length > 0) {
      demLenh.current.soLan += 1;
      for (const id of daDoi) demLenh.current.oDoi.add(id);
    }
    const mauId = kq.mau?.id;
    if (mauId) setLuot((prev) => ({ ...prev, mauId }));
    batDauNhap("go", false);

    const hoanTac = () => {
      if (daDoi.length > 0) {
        setCanhBao(truocCanhBao);
        setFields((prev) => {
          const next = { ...prev };
          for (const id of daDoi) if (prev[id] === r.truong[id]) next[id] = truocTruong[id];
          return next;
        });
        setOTuMau((prev) => {
          const moi = new Set([...prev].filter((id) => !daDoi.includes(id)));
          for (const id of truocMau) moi.add(id);
          return moi;
        });
      }
      // Sau khi Lưu, các dòng đã thành dòng của hồ sơ (đối tượng khác): không gỡ được nữa, nút Hoàn tác phần dòng bị ẩn (xem hoanTacDuocDong)
      if (luotLuu.current === luotLuuLuc) {
        if (r.chiDinhThem.length > 0) setChiDinh((prev) => prev.filter((row) => !r.chiDinhThem.includes(row)));
        if (r.thuocThem.length > 0) {
          setDonThuocRaw((prev) => prev.filter((row) => !r.thuocThem.includes(row)));
          setKhongKeDon(truocKhongKeDon);
        }
        goKhoiKetQua(r.chiDinhThem, r.thuocThem);
      }
    };
    const hoanTacDuocDong = () => luotLuu.current === luotLuuLuc;
    return { thongBao: r.thongBao, soO: r.soO, soVang: r.soVang, soChiDinh: r.chiDinhThem.length, soThuoc: r.thuocThem.length, hoanTac, hoanTacDuocDong };
  };

  /** Bản mới nhất của phiếu cho hàm bất đồng bộ (đọc sau khi chờ máy chủ) */
  const moi = useRef({ fields, banLuu, summary, chiDinh, donThuoc, khongKeDon });
  useEffect(() => { moi.current = { fields, banLuu, summary, chiDinh, donThuoc, khongKeDon }; });

  /**
   * Kết quả AI mới: áp thẳng vào phiếu (ô tô vàng, ô bác sĩ không nhắc tới là "AI đoán"), không đè ô bác sĩ đã gõ.
   * Server ghi nhận chấp nhận các thay đổi đã áp (bản ghi kiểm duyệt); chỉ định và ô bị bỏ qua vẫn để bác sĩ quyết định.
   */
  /**
   * Phần thuốc và thói quen của lượt AI (không đi qua đề xuất của server): dòng thuốc AI soạn từ lời bác sĩ (mã do code khớp danh mục),
   * rồi chỉ định/thuốc bác sĩ hay kê cho ICD chính nếu tab đang trống. Dòng tô vàng, đơn chưa duyệt; trả số dòng và cách hoàn tác.
   */
  const apThuocVaThoiQuen = (run: ClinicalExtraction, truongSau: Record<string, Truong>, chiDinhAiMoi: DongChiDinh[] = []) => {
    const dong = moi.current;
    const soan = soanDongThuocTuAi(run.draft.don_thuoc?.items, data.danhMuc.thuoc, data.vietTat, data.thoiQuen, dong.donThuoc);
    const icd = ["icd_ra_vien", "icd_ban_dau"].map((id) => splitCodes(truongSau[id]?.value ?? "")).find((ma) => ma.length > 0) ?? [];
    // Mỗi lượt khám chỉ tự điền thói quen một lần (nhớ theo hồ sơ: có dòng nguồn thói quen, hoặc cờ trên máy): bác sĩ đã xoá thì không điền lại
    const hoSoId = bridge?.latest().record.id;
    const daDienThoiQuen = Boolean(bridge?.latest().record.nguon_du_lieu.some((s) => s.nguon === "lich_su")) || (() => { try { return Boolean(hoSoId && localStorage.getItem(khoaThoiQuen(hoSoId))); } catch { return false; } })();
    const tq = daDienThoiQuen ? { chiDinhThem: [] as DongChiDinh[], thuocThem: [] as DongThuoc[] } : tuDienThoiQuen({ maIcdChinh: icd, thoiQuen: data.thoiQuen, danhMuc: data.danhMuc, chiDinhHienTai: [...dong.chiDinh, ...chiDinhAiMoi], thuocHienTai: dong.donThuoc, thuocMoiNoi: soan.them });
    if (tq.thuocThem.length + tq.chiDinhThem.length > 0) { try { if (hoSoId) localStorage.setItem(khoaThoiQuen(hoSoId), "1"); } catch { /* chỉ mất cờ nhớ trên máy */ } }
    const thuocThem = [...soan.them, ...tq.thuocThem];
    if (thuocThem.length === 0 && tq.chiDinhThem.length === 0) return { soThuoc: 0, soThoiQuen: 0, hoanTac: () => {}, hoanTacDuocDong: () => true };
    const luotLuuLuc = luotLuu.current;
    const truocKhongKeDon = dong.khongKeDon;
    if (thuocThem.length > 0) { setDonThuocRaw((prev) => [...prev, ...thuocThem]); setKhongKeDon(false); }
    if (tq.chiDinhThem.length > 0) setChiDinh((prev) => [...prev, ...tq.chiDinhThem]);
    // Số đo lượt thử: dòng thuốc AI soạn mang cờ tu_ai; dòng thói quen không phải AI
    setKetQua((prev) => ({ truong: prev?.truong ?? {}, daDien: prev?.daDien ?? [], boQua: prev?.boQua ?? [], chiDinh: [...(prev?.chiDinh ?? []), ...tq.chiDinhThem], donThuoc: [...(prev?.donThuoc ?? []), ...thuocThem] }));
    return {
      soThuoc: soan.them.length,
      soThoiQuen: tq.thuocThem.length + tq.chiDinhThem.length,
      hoanTac: () => {
        // Sau khi Lưu, dòng đã thành dòng của hồ sơ nên không gỡ được (nút Hoàn tác phần dòng bị ẩn)
        if (luotLuu.current !== luotLuuLuc) return;
        if (thuocThem.length > 0) { setDonThuocRaw((prev) => prev.filter((row) => !thuocThem.includes(row))); setKhongKeDon(truocKhongKeDon); }
        if (tq.chiDinhThem.length > 0) setChiDinh((prev) => prev.filter((row) => !tq.chiDinhThem.includes(row)));
        goKhoiKetQua(tq.chiDinhThem, thuocThem);
      },
      hoanTacDuocDong: () => luotLuu.current === luotLuuLuc,
    };
  };

  const apKetQuaAi = async (run: ClinicalExtraction): Promise<KetQuaApAi> => {
    if (!bridge) throw new Error("Chưa mở lượt khám.");
    const hoSo = bridge.latest().record;
    const set = await proposeChanges(hoSo.id, run.run_id);
    const base = bridge.latest().record;
    if (set.base_revision !== base.revision) throw new Error("Hồ sơ vừa đổi, chưa điền được.");
    const luc = moi.current;
    const kh = lapKeHoachApAi({ base, set, nguonAi: run.draft.nguon_ai, icd: { icd10: data.icd10, quyTac: data.quyTac }, chiDinhHienTai: luc.chiDinh, hienTai: luc.fields, banLuu: luc.banLuu.fields, tomTatHienTai: luc.summary, tomTatBanLuu: luc.banLuu.summary, daAiDien: new Set(nhoAiRef.current.dien) });
    const trong: KetQuaApAi = { soO: 0, soDoan: 0, soBoQua: kh.oBoQua.length, soConLai: kh.conLai.length, soChiDinh: 0, soThuoc: 0, soThoiQuen: 0, hoanTac: () => {}, hoanTacDuocDong: () => true, xem: () => {} };
    if (kh.chapNhanIds.length === 0) {
      const tq = apThuocVaThoiQuen(run, luc.fields);
      return { ...trong, soThuoc: tq.soThuoc, soThoiQuen: tq.soThoiQuen, hoanTac: tq.hoanTac, hoanTacDuocDong: tq.hoanTacDuocDong, xem: () => { if (tq.soThuoc + tq.soThoiQuen > 0) setTab("don_thuoc"); } };
    }
    const response = await decideChanges({ encounter_id: base.id, expected_revision: base.revision, run_id: run.run_id, accepted_ids: kh.chapNhanIds, rejected_ids: [] });
    bridge.publish(response);
    // Bác sĩ có thể gõ trong lúc chờ máy chủ: ô nào đã đổi từ lúc lập kế hoạch thì giữ chữ của bác sĩ
    const nay = moi.current;
    // Dòng chỉ định AI khớp chắc: thêm thẳng vào tab Chỉ định (server đã ghi nhận chấp nhận), bỏ dòng bác sĩ vừa thêm trùng trong lúc chờ
    const dongAiMoi = kh.chiDinhMoi.filter((row) => !nay.chiDinh.some((c) => khoaDong(c) === khoaDong(row)));
    const luotLuuChiDinh = luotLuu.current;
    const truocNoServices = noServices;
    if (dongAiMoi.length > 0) { setChiDinh((prev) => [...prev, ...dongAiMoi.filter((row) => !prev.some((c) => khoaDong(c) === khoaDong(row)))]); setNoServices(false); }
    const ids = Object.keys(kh.truongMoi).filter((id) => nay.fields[id] === luc.fields[id]);
    const moiTruong = Object.fromEntries(ids.map((id) => [id, kh.truongMoi[id]]));
    const truocTruong = Object.fromEntries(ids.map((id) => [id, nay.fields[id] ?? EMPTY]));
    const truocTomTat = nay.summary;
    const dungTomTat = kh.tomTat !== null && nay.summary === luc.summary ? kh.tomTat : null;
    const sach = nay.fields === nay.banLuu.fields;
    // Bản lưu = hồ sơ server vừa nhận; ô đã đổi tham chiếu so với bản lưu nghĩa là bác sĩ đang sửa
    const banMoi = { ...nay.banLuu.fields, ...kh.truongMoi };
    setBanLuu((prev) => ({ ...prev, fields: banMoi, summary: kh.tomTat ?? prev.summary }));
    setFields((prev) => {
      if (sach && prev === nay.fields) return banMoi;
      const next = { ...prev };
      for (const id of ids) if (prev[id] === nay.fields[id]) next[id] = moiTruong[id];
      return next;
    });
    if (dungTomTat !== null) setSummary(dungTomTat);
    const cu = nhoAiRef.current;
    const doanMoi = Object.fromEntries(ids.filter((id) => id in kh.doan).map((id) => [id, kh.doan[id]]));
    luuNhoAi({ dien: [...new Set([...cu.dien, ...ids])], doan: { ...Object.fromEntries(Object.entries(cu.doan).filter(([id]) => !ids.includes(id))), ...doanMoi } }, base.id);
    // Số đo lượt thử: ô AI điền (đoán ghi riêng)
    setKetQua((prev) => ({
      truong: { ...prev?.truong, ...moiTruong },
      daDien: [...(prev?.daDien ?? []).filter((muc) => !ids.includes(muc.id)), ...ids.map((id) => ({ id, nhan: id, nguon: "xem" as const, doan: id in doanMoi }))],
      boQua: prev?.boQua ?? [],
      chiDinh: [...(prev?.chiDinh ?? []), ...dongAiMoi],
      donThuoc: prev?.donThuoc ?? [],
    }));
    const hoanTac = () => {
      // Sau khi Lưu, dòng chỉ định đã thành dòng của hồ sơ: không gỡ được nữa
      if (dongAiMoi.length > 0 && luotLuu.current === luotLuuChiDinh) {
        setChiDinh((prev) => prev.filter((row) => !dongAiMoi.includes(row)));
        setNoServices(truocNoServices);
        goKhoiKetQua(dongAiMoi, []);
      }
      setFields((prev) => {
        const next = { ...prev };
        for (const id of ids) if (prev[id] === moiTruong[id]) next[id] = truocTruong[id];
        return next;
      });
      if (dungTomTat !== null) setSummary((prev) => (prev === dungTomTat ? truocTomTat : prev));
      const dang = nhoAiRef.current;
      luuNhoAi({ dien: dang.dien.filter((id) => !ids.includes(id)), doan: Object.fromEntries(Object.entries(dang.doan).filter(([id]) => !ids.includes(id))) }, base.id);
      setKetQua((prev) => (prev ? { ...prev, daDien: prev.daDien.filter((muc) => !ids.includes(muc.id)) } : prev));
    };
    const tq = apThuocVaThoiQuen(run, { ...nay.fields, ...moiTruong }, dongAiMoi);
    return { ...trong, soO: ids.length, soDoan: Object.keys(doanMoi).length, soChiDinh: dongAiMoi.length, soThuoc: tq.soThuoc, soThoiQuen: tq.soThoiQuen, hoanTac: () => { hoanTac(); tq.hoanTac(); }, hoanTacDuocDong: () => tq.hoanTacDuocDong() && (dongAiMoi.length === 0 || luotLuu.current === luotLuuChiDinh), xem: () => { if (ids[0]) goTo(ids[0]); else if (dongAiMoi.length > 0) setTab("chi_dinh"); else if (tq.soThuoc + tq.soThoiQuen > 0) setTab("don_thuoc"); } };
  };

  /** Ghi số đo lượt thử vào data/sessions/ (chỉ số đếm), hiện ở trang Kết quả thử nghiệm. Trả câu báo thêm */
  const ghiLuot = async (): Promise<string> => {
    const dem = demTab.current;
    if (!ketQua && dem.kyTuGo === 0 && dem.nhan.length === 0 && demLenh.current.soLan === 0) return "";
    if (luot.daGhi) return "";
    // Mốc sớm hơn trong hai mốc (mở phiếu ở Đang khám, gõ chữ đầu); lượt chỉ có mốc gõ chữ thì ghi "go_chu"
    const moPhieu = moPhieuLuc.current !== null && (luot.batDau === null || moPhieuLuc.current <= luot.batDau);
    const mocBatDau = moPhieu ? moPhieuLuc.current : luot.batDau;
    try {
      await luuLuotThu({
        kieu_nhap: luot.kieuNhap,
        tu_ca_mau: luot.tuCaMau,
        ca_mau_id: luot.tuCaMau ? data.cauMau.id : null,
        mau_id: luot.mauId,
        provider: luot.provider,
        moc_bat_dau: moPhieu ? "mo_phieu" : "go_chu",
        thoi_gian_giay: mocBatDau === null ? 0 : Math.round((Date.now() - mocBatDau) / 100) / 10,
        ...demLuot(fields, ketQua?.daDien ?? [], dongAi.tong, chiDinh, donThuoc, data.danhMuc.thuoc, data.ca.canh_bao_di_ung),
        so_muc_danh_muc: dongAi.tong,
        so_muc_khop: dongAi.khop,
        so_muc_khong_khop: dongAi.tong - dongAi.khop,
        goi_y_tab: tabBat,
        so_goi_y_hien: dem.hien.size,
        so_goi_y_nhan: dem.nhan.length,
        so_goi_y_nhan_roi_sua: dem.nhan.filter(({ id, cau }) => !(fields[id]?.value ?? "").includes(cau)).length,
        so_ky_tu_goi_y: dem.kyTuGoiY,
        so_ky_tu_go: dem.kyTuGo,
        giao_dien: "gon",
        so_lan_bam_chuot: soLanBam.current,
        so_lenh_nhanh: demLenh.current.soLan,
        so_o_lenh_nhanh: demLenh.current.oDoi.size,
        so_cho_vang: conXem,
      });
      setLuot((prev) => ({ ...prev, daGhi: true }));
      return "";
    } catch {
      return " Chưa ghi được số đo lượt thử, hãy bấm Lưu lại.";
    }
  };

  const save = async () => {
    if (saveLock.current || loadingRecord) return;
    if (data.trinhDien) {
      notify("Trang trình diễn không ghi hồ sơ. Mở trang chính để lưu phiếu và chỉ định.");
      return;
    }
    if (!bridge || !clinical) {
      setClinicalError("Chưa mở lượt khám để lưu phiếu.");
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setClinicalError("");
    const snapshot = { fields: doiNguonKhiLuu(fields, oTuMau), chiDinh, chiDinhLyDo: clinicalInfo, chiDinhDeCap: noServices ? "khong_chi_dinh" as const : "chua_de_cap" as const, donThuoc: chuanHoaNguonThuoc(donThuoc, { giuAi: true }).map((row) => ({ ...row, khi_can: Boolean(row.khi_can), so_luong_ke: row.so_luong_ke ?? "" })), donThuocDeCap: donThuoc.length > 0 ? "co_ke_don" as const : khongKeDon ? "khong_ke_don" as const : "chua_de_cap" as const, trangThai: trangThai as TrangThai };
    try {
      const current = bridge.latest().record;
      const response = await luuHoSo(snapshot, { id: current.id, revision: current.revision }, summary || null);
      bridge.publish(response);
      macDinhChuaLuu.current = false;
      luotLuu.current += 1;
      const savedRows = response.snapshot.chiDinh;
      setChiDinh(rows => rows === snapshot.chiDinh ? savedRows : rows);
      const savedDrugs = response.snapshot.donThuoc ?? [];
      setDonThuocRaw(rows => rows === donThuoc ? savedDrugs : rows);
      // Ô do mẫu điền đã lưu như bác sĩ nhập: đổi nguồn trên màn hình theo bản vừa lưu
      setFields(prev => prev === fields ? snapshot.fields : prev);
      // Ô còn chỗ [..] chưa điền vẫn là ô do mẫu: giữ trong oTuMau để lần lưu sau (khi đã điền) mới đổi thành chữ bác sĩ
      setOTuMau(new Set([...oTuMau].filter(id => ["cu", "xem"].includes(snapshot.fields[id]?.nguon ?? ""))));
      setBanLuu({ fields: snapshot.fields, chiDinh: savedRows, donThuoc: savedDrugs, khongKeDon: response.snapshot.donThuocDeCap === "khong_ke_don", trangThai: snapshot.trangThai, summary, noServices, clinicalInfo });
      setReviewConfirmed(false); setScopesChosen([]);
      setLastEdit({ nguoi: response.record.audit.updated_by, luc: nowText() });
      const ghiChu = await ghiLuot();
      notify(`Đã lưu phiếu, chỉ định và đơn thuốc, phiên bản ${response.record.revision}.` + ghiChu);
    } catch (error) {
      setClinicalError(error instanceof Error ? error.message : "Không lưu được hồ sơ.");
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const soDong = { chi_dinh: chiDinh.length, don_thuoc: donThuoc.length, phieu: 0 };
  // Có gợi ý khớp chẩn đoán (đơn đã kê hoặc bộ mẫu) thì đánh dấu biểu tượng Sparkles trên tab, để bác sĩ đang ở phiếu khám biết
  const boMau = ghepGoiY(
    [...new Set(["icd_ra_vien", "icd_ban_dau", "icd_kem_theo"].flatMap((id) => splitCodes(api.get(id).value)))],
    data,
  ).map((item) => item.mau);
  const coGoiY = {
    phieu: false,
    chi_dinh: boMau.some((mau) => mau.chiDinh.length > 0),
    don_thuoc: boMau.some((mau) => mau.donThuoc.length > 0),
  };
  const khoaThaoTac = saving || loadingRecord || chuaLuu;
  // Phiếu mới chưa có chữ ở các ô chính: bong bóng tự mở lúc vào phiếu để bác sĩ gõ mẫu hoặc nói ngay (BongBong chỉ xét lúc mở trang).
  // Có lượt khám thì xét hồ sơ máy chủ, vì phiếu trên màn chỉ được đổ hồ sơ sau lần vẽ đầu.
  const oLucMo = bridge ? bridge.response.snapshot.fields : fields;
  const phieuTrong = !khoa && O_CHINH.every((id) => !oLucMo[id]?.value.trim());
  /** Quay lại màn lượt khám của bệnh nhân (hoặc Lịch khám); trang trình diễn không có lượt thật thì chỉ báo mô phỏng */
  const quayLai = () => {
    if (!bridge) { notify(MO_PHONG); return; }
    if (bridge.recordingActive) { notify("Hãy dừng ghi âm trước khi quay lại."); return; }
    if (chuaLuu && !window.confirm("Phiếu còn thay đổi chưa Lưu. Vẫn quay lại?")) return;
    router.push(record?.appointment_id ? visitHref(record.appointment_id) : "/");
  };
  return (
    <EformContext.Provider value={api}>
      <div
        className="flex flex-1 flex-col bg-emr-nen text-sm text-ef-chu print:hidden"
        style={KHUNG}
        onClickCapture={() => {
          soLanBam.current += 1;
        }}
      >
        <EformHeader lastEdit={lastEdit} expanded={expanded} onToggleExpand={() => setExpanded((open) => !open)} />

        <div className={`mx-auto grid w-full flex-1 items-start gap-3 px-4 pb-20 pt-3 sm:px-6 ${expanded ? "" : "max-w-[90rem]"}`}>
          <main className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-ef-vien">
              <div>
                <h1 className="text-lg font-semibold text-ef-dam">Phiếu khám ngoại trú</h1>
                <div role="tablist" className="mt-1 flex flex-wrap gap-1">
                  {TABS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === item.id}
                      onClick={() => setTab(item.id)}
                      className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-ef-xanh ${
                        tab === item.id ? "border-emr-muc bg-emr-muc font-semibold text-white" : "border-transparent text-ef-phu hover:text-ef-dam"
                      }`}
                    >
                      {item.nhan}
                      {coGoiY[item.id] && (
                        <span className={tab === item.id ? "text-white" : "text-tim"} title="Có gợi ý theo chẩn đoán">
                          <Sparkles size={14} aria-hidden="true" />
                        </span>
                      )}
                      {item.id !== "phieu" && soDong[item.id] > 0 && (
                        <span className="rounded-full bg-tim px-1.5 text-xs font-semibold leading-[18px] text-white">{soDong[item.id]}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-0.5 pb-1.5">
                {tab === "phieu" && (
                  <MenuNho nhan={<CircleHelp size={16} aria-hidden="true" />} title="Chú giải màu ô" ariaLabel="Chú giải màu ô" className={NUT_ICON}>
                    {() => (
                      <div className="space-y-1.5 p-1.5 text-xs text-ef-phu">
                        <p className="font-semibold text-ef-chu">Chú giải</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <SourceBadge nguon="ai" />
                          <SourceBadge nguon="xem" />
                          <SourceBadge nguon="sua" />
                          <BcytTag />
                        </div>
                      </div>
                    )}
                  </MenuNho>
                )}
                <MenuNho nhan={<Ellipsis size={16} aria-hidden="true" />} title="Lịch sử lưu, gợi ý chữ mờ" ariaLabel="Thêm tuỳ chọn phiếu" className={NUT_ICON}>
                  {(dong) => (
                    <div className="space-y-2 p-1.5 text-[13px]">
                      <div>
                        <p className="font-semibold text-ef-chu">Lịch sử lưu</p>
                        <p className="text-xs text-ef-phu">Phiếu khám, chỉ định dịch vụ và đơn thuốc · {clinical ? `Bản lưu ${clinical.revision}` : "Chưa có bản lưu"}</p>
                        {clinical && (
                          <button type="button" className={`${BTN_OUTLINE} mt-1.5`} onClick={() => { dong(); void reloadSaved(); }} disabled={saving || loadingRecord}>
                            {loadingRecord ? "Đang tải…" : chuaLuu ? "Tải bản lưu (bỏ thay đổi trên màn)" : "Tải bản lưu"}
                          </button>
                        )}
                      </div>
                      {bridge && record && (
                        <button type="button" className={`${MUC_MENU} border-t border-ef-vien/70 pt-2`} onClick={() => { dong(); setShowDuyet(true); }}>
                          <ClipboardCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ef-xanh" />
                          <span>
                            Duyệt từng phần…
                            <span className="block text-xs text-ef-phu">{duyetDu && !chuaLuu ? "Đã duyệt đủ các phần" : "Bấm In cũng tự ghi nhận duyệt"}</span>
                          </span>
                        </button>
                      )}
                      <label className="flex cursor-pointer items-center gap-1.5 border-t border-ef-vien/70 pt-2 text-ef-chu" title="Tắt để đo lượt đối chứng không có gợi ý">
                        <input type="checkbox" checked={tabBat} onChange={(e) => setTabBat(e.target.checked)} className="accent-ef-xanh" />
                        Gợi ý chữ mờ, bấm Tab để nhận
                      </label>
                    </div>
                  )}
                </MenuNho>
              </div>
            </div>

            {clinicalError && <p role="alert" className="rounded-lg border border-ef-do bg-ef-do-nhat px-4 py-3 text-ef-do">{clinicalError}</p>}

            {khoa && (
              <p role="status" className="rounded-lg border border-ef-vien bg-white px-4 py-2.5 text-[13px] text-ef-chu">
                <Lock aria-hidden className="inline size-[1em] align-[-0.125em]" /> Lượt khám đã <strong>Hoàn tất</strong>, phiếu chỉ đọc.
              </p>
            )}

            {/* fieldset disabled khóa mọi ô nhập và nút bên trong khi phiếu đã hoàn thành */}
            <fieldset disabled={khoa || saving || loadingRecord} className="contents">
              {tab === "phieu" && <EformForm noiSoiEnabled={trangThai === TRANG_THAI_NOI_SOI} />}
              {tab === "don_thuoc" && <DonThuocTab rows={donThuoc} onChange={setDonThuoc} khongKeDon={khongKeDon} onKhongKeDon={setKhongKeDon} />}
              {tab === "chi_dinh" && <ChiDinhTab rows={chiDinh} onChange={setChiDinh} onSave={save} saving={saving} noServices={noServices} onNoServices={setNoServices} clinicalInfo={clinicalInfo} onClinicalInfo={setClinicalInfo} />}
            </fieldset>
          </main>

          <BongBong dangGhi={bridge?.recordingActive ?? false} tuMo={phieuTrong}>
            <fieldset disabled={khoa || saving || loadingRecord} className="contents">
              <TroLyAi
                bridge={bridge ?? null}
                dirty={chuaLuu}
                onDecided={(response) => { finish(response); notify("Đã lưu quyết định về các đề xuất AI. Hãy xem lại phiếu trước khi duyệt."); }}
                onBatDau={batDauNhap}
                onLenh={apLenh}
                onKetQuaAi={bridge ? apKetQuaAi : undefined}
                vanBanDau={kichBan === 3 ? data.trinhDien?.lenh : undefined}
                hoiThoai={kichBan === 4 ? data.trinhDien?.hoiThoai : undefined}
                tomTatGhiAm={<>
                  <label className="block text-xs font-semibold" htmlFor="clinical-summary">Tóm tắt buổi khám</label>
                  <textarea id="clinical-summary" aria-label="Tóm tắt buổi khám" className="w-full rounded border border-ef-vien p-2" rows={3} value={summary} onChange={event => { setSummary(event.target.value); setReviewConfirmed(false); }} disabled={saving || loadingRecord} />
                  {lastExtraction && <details className="text-xs"><summary>Nguồn và điểm cần kiểm tra của lượt AI gần nhất</summary>
                    <ul className="list-disc pl-5">{lastExtraction.draft.can_xem_lai.map((issue, i) => <li key={i}>{issue.mo_ta}</li>)}</ul>
                    <ul className="mt-2 list-disc pl-5">{lastExtraction.draft.bang_chung.map((item, i) => <li key={i}>{item.field_path}: “{item.trich_doan}”</li>)}</ul>
                  </details>}
                  {bridge && record && <RecordingSessions sessions={record.recording_sessions} busy={saving || bridge.busy} onDiscard={(session) => { void bridge.discardSession(session).catch((error) => setClinicalError(error instanceof Error ? error.message : "Không bỏ được phần chưa duyệt.")); }} />}
                </>}
              />
            </fieldset>
          </BongBong>
        </div>

        {toast && (
          <div role="status" className="fixed bottom-20 tall:bottom-32 left-1/2 z-40 max-w-[90vw] -translate-x-1/2 rounded-lg bg-ef-dam px-4 py-2.5 text-sm text-white shadow-lg">
            {toast}
          </div>
        )}

        {/* Thanh đáy nền xanh: màn cao (≥ 760px) có thêm hàng trạng thái dạng viên thuốc phía trên, màn thấp chỉ một hàng với ô chọn ▾ */}
        <div className="sticky bottom-0 z-30 border-t border-emr-day bg-emr-day text-white shadow-[0_-2px_8px_rgba(26,37,51,0.12)]">
          <div
            role="group"
            aria-label="Chọn trạng thái lượt khám"
            className="mx-auto hidden flex-wrap items-center gap-1.5 px-6 pt-1.5 tall:flex"
          >
            {trangThaiThuong.map((item) => nutTrangThai(item))}
            <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-white/50" />
            {trangThaiRuiRo.map((item) => nutTrangThai(item))}
          </div>
          <div className="mx-auto flex items-center gap-1.5 px-4 py-1.5 sm:gap-2 sm:px-6">
            <button type="button" aria-label="Quay lại" title="Quay lại lượt khám" className={`${BTN_TRANG} whitespace-nowrap`} onClick={quayLai}>
              <ArrowLeft size={16} aria-hidden="true" className="inline" />
              <span className="hidden sm:inline"> Quay lại</span>
            </button>
            <label className="flex min-w-0 items-center gap-1.5 text-[13px] text-white tall:hidden">
              <span className="hidden whitespace-nowrap sm:inline">Trạng thái:</span>
              <select
                aria-label="Trạng thái lượt khám"
                value={trangThai}
                onChange={(e) => chonTrangThai(e.target.value)}
                disabled={saving || loadingRecord}
                className="min-w-0 rounded-md border border-white bg-white px-2 py-1 text-[13px] font-semibold text-ef-dam hover:bg-emr-nen focus-visible:outline-2 focus-visible:outline-white disabled:opacity-50"
              >
                {data.tuyChon.trang_thai.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>

            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <button type="button" aria-label="Báo cáo y tế" className={`${BTN_TRANG} whitespace-nowrap`} onClick={() => setShowReport(true)}>
                <span className="sm:hidden">BCYT</span>
                <span className="hidden sm:inline">Báo cáo y tế</span>
              </button>
              <MenuNho
                len
                title="In phiếu khám hoặc đơn thuốc"
                className={`${BTN_PHU} inline-flex items-center gap-1 whitespace-nowrap`}
                nhan={<><Printer size={15} aria-hidden="true" /> In <ChevronDown size={14} aria-hidden="true" /></>}
              >
                {(dong) => (
                  <>
                    <button type="button" className={MUC_MENU} disabled={!dkIn?.phieu.ok || saving} onClick={() => { dong(); inBan("phieu-kham"); }}>
                      <span>
                        Phiếu khám (kèm chỉ định)
                        {!dkIn?.phieu.ok && <span className="block text-xs text-ef-phu">{dkIn?.phieu.lyDo ?? "Chưa có hồ sơ"}</span>}
                      </span>
                    </button>
                    <button type="button" className={MUC_MENU} disabled={!dkIn?.don.ok || saving} onClick={() => { dong(); inBan("don-thuoc"); }}>
                      <span>
                        Đơn thuốc
                        {!dkIn?.don.ok && <span className="block text-xs text-ef-phu">{dkIn?.don.lyDo ?? "Chưa có hồ sơ"}</span>}
                      </span>
                    </button>
                  </>
                )}
              </MenuNho>
              <button type="button" title="Lưu phiếu, chỉ định và đơn thuốc" className={`${BTN_LUU} inline-flex items-center justify-center gap-2 whitespace-nowrap px-4 py-1.5 text-sm sm:min-w-36`} onClick={save} disabled={saving || loadingRecord || khoa}>
                {saving ? "Đang lưu…" : "Lưu"}
                {conXem > 0 && (
                  <span className="rounded-full bg-white px-2 py-px text-xs font-semibold text-xem" title="Số chỗ cần xem lại (AI chưa chắc hoặc thuốc cần chọn đúng), bác sĩ nên xem lại trước khi Lưu">
                    {conXem}
                    <span className="hidden sm:inline"> cần xem lại</span>
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label="Lên đầu trang"
                title="Lên đầu trang"
                className={`${BTN_TRANG} hidden sm:block`}
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              >
                <ArrowUp size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {showReport && <BaoCaoDialog onClose={() => setShowReport(false)} />}
        {nhacIn && (
          <NhacInDialog
            nhan={nhacIn.nhan}
            soO={oChuaXem.length + thuocAiKhi(nhacIn.viec).length + thoiQuenKhi(nhacIn.viec).length}
            soDoan={nhacAi.doan.length}
            loiDon={loiDonKhi(nhacIn.viec)}
            hoanTat={nhacIn.viec === "hoan-tat"}
            nutVan={nhacIn.viec === "hoan-tat" ? "Vẫn hoàn tất" : "Vẫn in"}
            dangXuLy={saving || loadingRecord}
            onXem={() => {
              const dau = oChuaXem[0];
              if (nhacIn.viec !== "phieu-kham" && loiDon.length > 0) setTab("don_thuoc");
              else if (dau) goTo(dau);
              else setTab("don_thuoc");
            }}
            onVan={() => {
              const viec = nhacIn.viec;
              if (viec === "hoan-tat") transition("complete");
              else void inNgay(viec);
            }}
            onClose={() => setNhacIn(null)}
          />
        )}
        {showDuyet && bridge && record && (
          <DuyetDialog
            muc={duyet.map(({ scope, state }) => ({ scope, state, nhan: scopeLabel(record, scope) }))}
            chon={scopesChosen}
            onChon={setScopesChosen}
            daKiemTra={reviewConfirmed}
            onDaKiemTra={setReviewConfirmed}
            onDuyet={approveChosen}
            khoaThaoTac={khoaThaoTac}
            khoa={khoa}
            chuaLuu={chuaLuu}
            duyetDu={duyetDu}
            donChuaDeCap={record.don_thuoc?.de_cap === "chua_de_cap"}
            inPhieu={dkIn?.phieu.ok ? () => inBan("phieu-kham") : undefined}
            inDon={dkIn?.don.ok ? () => inBan("don-thuoc") : undefined}
            onClose={() => setShowDuyet(false)}
          />
        )}
      </div>

      {inDuoc && banInSnapshot && choIn(loaiIn) ? (
        <EformContext.Provider value={printApi}>
          <BanIn
            loai={loaiIn}
            chiDinh={banInSnapshot.chiDinh}
            donThuoc={banInSnapshot.donThuoc ?? []}
            trangThai={banInSnapshot.trangThai}
            summary={inDuoc.tom_tat ?? ""}
            followUpText={inDuoc.phieu_kham.hen_tai_kham.nguyen_van ?? undefined}
            duyet={loaiIn === "don-thuoc"
              ? approvalState(inDuoc, "prescription") === "current" ? banDuyet("Bản đã duyệt đơn thuốc", inDuoc.revision, duyetMoiNhat(inDuoc, "prescription")) : banDuyet("Bản in đơn thuốc", inDuoc.revision)
              : phieuDaDuyetDu(inDuoc) ? banDuyet("Bản đã duyệt phiếu khám", inDuoc.revision, duyetPhieuMoiNhat(inDuoc)) : banDuyet("Bản in phiếu khám", inDuoc.revision)}
          />
        </EformContext.Provider>
      ) : <p className="hidden print:block">Phiếu còn thay đổi chưa Lưu. Hãy bấm Lưu trước khi in.</p>}
    </EformContext.Provider>
  );
}
