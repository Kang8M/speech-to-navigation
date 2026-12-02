"use client";

import { Check, Settings, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MicButton } from "@/client/chung/MicButton";
import { ClinicalChanges } from "@/client/eform/ClinicalChanges";
import { useEform } from "@/client/eform/EformContext";
import { tachGoTat } from "@/shared/eform/go-tat";
import { dungMau, xuLyLenh, type KetQuaLenh, type LenhDien } from "@/shared/eform/lenh-nhanh";
import { goiYTenMau, type PhieuMau } from "@/shared/eform/phieu-mau";
import type { EncounterBridge } from "@/client/eform/encounter-bridge";
import { checkClinicalPrivacy, extractClinicalDraft, recordingApi, type ClinicalResponse } from "@/client/clinical-api";
import type { ClinicalExtraction, PrivacyCheckResult, SpeakerMode, TranscriptBinding } from "@/shared/clinical/api";
import { privacyReviewRisks } from "@/shared/clinical/privacy";
import { cheDoGuiDi, ganVaiTroChoDoan, noiChu } from "@/shared/clinical/vai-tro-nguoi-noi";
import { NHAN_CHE, RULES, TEN_LY_DO_CHAN, TEN_RULE, gioVN, nhanNer } from "@/shared/clinical/pii/nhan";
import type { RecordingSession } from "@/shared/clinical/types";
import type { InputMode } from "@/shared/metrics";
import { FOCUS } from "@/client/chung/kieu-tro-ly";

export type TabId = "phieu" | "chi_dinh" | "don_thuoc";

/** Kết quả áp một mẫu hoặc gõ tắt vào phiếu: chỉ đọc cho trình đọc màn hình và giữ nút Hoàn tác.
 * Không hiện dòng đếm "N ô cần xem" (30/11): số đó không cập nhật khi bác sĩ sửa, ô vàng trên phiếu đã đủ. */
export interface KetQuaApLenh {
  thongBao: string;
  soO: number;
  soVang: number;
  soChiDinh: number;
  soThuoc: number;
  hoanTac: () => void;
  /** Sau khi Lưu, dòng chỉ định/thuốc vừa áp không gỡ được nữa: false thì ẩn nút Hoàn tác nếu không còn ô nào để trả */
  hoanTacDuocDong?: () => boolean;
}

/** Kết quả áp thẳng lượt AI vào phiếu: số đếm cho dòng kết quả, nút Xem và Hoàn tác */
export interface KetQuaApAi {
  soO: number;
  /** Trong soO: ô AI đoán, bác sĩ chưa nhắc tới */
  soDoan: number;
  /** Ô đã có chữ của bác sĩ nên AI không đè */
  soBoQua: number;
  /** Đề xuất chưa áp (chỉ định dịch vụ, ô bị bỏ qua): bác sĩ quyết định ở mục "Đề xuất khác của AI" */
  soConLai: number;
  /** Dòng chỉ định AI khớp danh mục chắc chắn, vừa thêm thẳng vào tab Chỉ định (chưa duyệt) */
  soChiDinh: number;
  /** Dòng thuốc AI soạn từ lời bác sĩ vừa thêm vào Đơn thuốc (chưa duyệt) */
  soThuoc: number;
  /** Dòng chỉ định và thuốc tự điền theo thói quen của bác sĩ cho ICD chính */
  soThoiQuen: number;
  hoanTac: () => void;
  /** Sau khi Lưu, dòng thuốc/chỉ định vừa áp không gỡ được nữa: false thì ẩn nút Hoàn tác nếu không còn ô nào để trả */
  hoanTacDuocDong?: () => boolean;
  xem: () => void;
}

interface Props {
  /** Không có bridge (trang trình diễn): vẫn điền mẫu và gõ tắt trên máy, nhưng không gửi AI vì không có lượt khám */
  bridge: EncounterBridge | null;
  /** Phiếu còn thay đổi chưa lưu: chưa cho quyết định đề xuất AI */
  dirty: boolean;
  onDecided: (response: ClinicalResponse) => void;
  onBatDau: (mode: InputMode, sample: boolean) => void;
  /** Áp mẫu hoặc gõ tắt vào phiếu ngay trên máy (không gọi AI) */
  onLenh: (kq: LenhDien) => KetQuaApLenh;
  /** Lượt AI mới xong: áp thẳng vào phiếu (tô vàng) và ghi nhận quyết định lên máy chủ. Lỗi thì bản nháp vẫn hiện để bác sĩ chọn tay */
  onKetQuaAi?: (run: ClinicalExtraction) => Promise<KetQuaApAi>;
  vanBanDau?: string;
  hoiThoai?: { ai: "BS" | "BN"; cau: string }[];
  /** Nội dung mục thu gọn "Tóm tắt buổi khám & ghi âm" (tóm tắt, phiên ghi âm); nút Ghi âm đặt đầu mục này */
  tomTatGhiAm?: ReactNode;
}

const NUT_LINK = `rounded px-1 text-xs font-semibold text-tim underline-offset-2 hover:underline ${FOCUS}`;
const NUT_NHO = `rounded-md border border-tim-vien bg-white px-2.5 py-1 text-xs font-medium text-tim hover:bg-tim-nhat disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const NUT_GUI = `rounded-lg bg-tim px-3 py-1.5 text-xs font-semibold text-white hover:bg-tim/90 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;

const KHONG_THAY_MAU = "Không thấy mẫu hay gõ tắt nào.";

const MAU_HOI_THOAI = "BN: Đau họng 3 ngày, không sốt.\nBS: Khám thấy họng đỏ. Chẩn đoán ban đầu viêm họng cấp. Chỉ định nội soi họng, số lượng 1. Lời dặn uống đủ nước. Hẹn tái khám sau 3 ngày.";

const OPEN_STATES: RecordingSession["state"][] = ["opening", "recording", "finalizing"];

/** Bản đã che: tô các nhãn [..] để bác sĩ thấy chỗ nào đã được thay. */
function BanDaChe({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(NHAN_CHE)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    parts.push(<mark key={m.index} className="rounded bg-tim-nhat px-0.5 font-semibold text-tim ring-1 ring-tim-vien">{m[0]}</mark>);
    at = m.index + m[0].length;
  }
  parts.push(text.slice(at));
  return <p className="whitespace-pre-wrap break-words rounded-md border border-ef-vien bg-white px-3 py-2 text-sm leading-6 text-ef-chu">{parts}</p>;
}
const usable = (session: RecordingSession) => session.content_state !== "discarded";

export function TroLyAi({ bridge, dirty, onDecided, onBatDau, onLenh, onKetQuaAi, vanBanDau, hoiThoai, tomTatGhiAm }: Props) {
  const { data } = useEform();
  // Ô nhập giữ chữ gốc, chỉ nằm trong bộ nhớ trình duyệt; máy chủ là nơi duy nhất che trước khi tạo bản nháp.
  const [text, setText] = useState(() => vanBanDau ?? "");
  const [mode, setMode] = useState<SpeakerMode>("conversation");
  /** Chữ tạm từ micro (chưa chốt): hiện nối sau nội dung trong ô nhập để bác sĩ thấy máy đang nghe được gì */
  const [interim, setInterim] = useState("");
  const [check, setCheck] = useState<PrivacyCheckResult | null>(null);
  const [extraction, setExtraction] = useState<ClinicalExtraction | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  /** Các phiên bản nội dung đã phát hành mã kiểm tra; sửa chữ sau đó phải tăng phiên bản trước khi kiểm tra lại. */
  const usedRevisions = useRef(new Set<string>());
  const appendRef = useRef<(chunk: string, sessionId: string) => void>(() => {});
  /** Phiên ghi âm vừa nối chữ vào ô: cùng phiên thì nối bằng dấu cách để câu không bị ngắt dòng giữa chừng */
  const lastMicSession = useRef<string | null>(null);
  /** Bản sao để vẽ: ô đang nối tiếp chữ của một phiên ghi âm (chữ tạm nối bằng dấu cách) */
  const [noiTiepMic, setNoiTiepMic] = useState(false);
  /** Đoạn chữ của lần ghi âm đang chạy bắt đầu từ vị trí này trong ô nhập; dừng ghi thì đổi nhãn người nói trong đoạn đó */
  const micBlock = useRef<{ sessionId: string; start: number } | null>(null);
  const lyDoVaiTroRef = useRef("");
  /** Người nói khớp giọng bác sĩ đã đăng ký ở lần ghi vừa dừng (STT backend báo khi chốt phiên) */
  const giongBacSiRef = useRef<number | null>(null);
  const [dangGhi, setDangGhi] = useState(false);
  /** Kết quả tự phân vai bác sĩ/bệnh nhân của lần ghi gần nhất */
  const [lyDoVaiTro, setLyDoVaiTro] = useState("");
  const encounterId = bridge?.response.record.id ?? null;
  const record = bridge?.response.record ?? null;
  const canWrite = record?.status === "dang_kham";

  function invalidate() {
    sequence.current += 1;
    setCheck(null);
    setExtraction(null);
    setReviewed(false);
    setError(null);
    setLoading(false);
  }

  /** Bác sĩ gõ trong ô: bản đã che cũ không còn đúng, nhưng giữ bản nháp AI đang chờ quyết định (đề xuất đã nằm trên máy chủ) */
  function suaChu(next: string) {
    sequence.current += 1;
    setCheck(null);
    setReviewed(false);
    setError(null);
    setLoading(false);
    lastMicSession.current = null;
    setNoiTiepMic(false);
    setText(next);
  }

  function setInput(next: string) {
    invalidate();
    lastMicSession.current = null;
    setNoiTiepMic(false);
    setText(next);
  }

  function appendInput(chunk: string, sessionId: string) {
    invalidate();
    const cungLanGhi = lastMicSession.current === sessionId;
    lastMicSession.current = sessionId;
    setNoiTiepMic(true);
    // Vị trí bắt đầu chỉ biết khi updater chạy; ghi một lần (React dev gọi updater hai lần, lần sau giữ nguyên).
    const block = cungLanGhi ? null : { sessionId, start: -1 };
    if (block) micBlock.current = block;
    setText((current) => {
      if (block && block.start < 0) block.start = current ? current.length + 1 : 0;
      return noiChu(current, chunk, cungLanGhi);
    });
  }

  /** Dừng ghi: đổi "Người nói N:" trong đoạn vừa ghi thành BS/BN theo nội dung; bác sĩ không phải chọn gì. */
  function ketThucGhi() {
    setDangGhi(false);
    // Lấy đoạn ra ngoài updater: updater phải thuần (React dev gọi hai lần), không được xóa ref bên trong.
    const block = micBlock.current;
    const giongBacSi = giongBacSiRef.current;
    micBlock.current = null;
    giongBacSiRef.current = null;
    setText((current) => {
      if (!block || block.start < 0) { lyDoVaiTroRef.current = ""; return current; }
      const { text: daGan, ketQua } = ganVaiTroChoDoan(current.slice(block.start), giongBacSi);
      lyDoVaiTroRef.current = ketQua.lyDo;
      return current.slice(0, block.start) + daGan;
    });
    // Hàng đợi state xử lý theo thứ tự khai báo hook: text (ở trên) chạy trước nên ref đã có lý do.
    setLyDoVaiTro(() => lyDoVaiTroRef.current);
  }
  useEffect(() => { appendRef.current = appendInput; });

  const dangNghe = dangGhi || Boolean(interim);

  // --- Mẫu và gõ tắt: chạy trên máy, không gửi chữ đi đâu ---
  const [ketQuaAp, setKetQuaAp] = useState<KetQuaApLenh | null>(null);
  const [ketQuaAi, setKetQuaAi] = useState<KetQuaApAi | null>(null);
  const [thongBaoLenh, setThongBaoLenh] = useState("");
  /** Lệnh khớp nhiều mẫu: chờ bác sĩ chọn một */
  const [choChon, setChoChon] = useState<Extract<KetQuaLenh, { loai: "chon_mau" }> | null>(null);
  /** Dòng gợi ý đang chọn bằng phím mũi tên; -1 là chưa chọn (Enter gửi đúng chữ đã gõ) */
  const [chonGoiY, setChonGoiY] = useState(-1);
  const [anGoiY, setAnGoiY] = useState(false);
  const goiY = useMemo(
    () => (anGoiY || dangNghe || text.includes("\n") ? [] : goiYTenMau(text, data.phieuMau)),
    [anGoiY, dangNghe, text, data.phieuMau],
  );

  function dienLenh(kq: LenhDien) {
    setChoChon(null);
    setChonGoiY(-1);
    const ketQua = onLenh(kq);
    setKetQuaAp(ketQua);
    setKetQuaAi(null);
    // Phần chi tiết không điền được ở lại trong ô: Enter lần nữa để gửi Trợ lý AI
    const du = kq.phanDu.join(", ");
    suaChu(du);
    setThongBaoLenh(du ? `"${du}" chưa điền được vào mẫu. Enter để gửi Trợ lý AI, hoặc xóa đi.` : "");
  }

  function chonMau(mau: PhieuMau) {
    dienLenh(dungMau(mau, "", tachGoTat("", data.goTat), data.vietTat));
  }

  /** Enter: một dòng khớp mẫu/gõ tắt thì điền ngay trên máy; còn lại (mô tả ca, hội thoại, chữ từ micro) gửi Trợ lý AI */
  function guiDi() {
    const t = text.trim();
    if (!t || loading || dangNghe) return;
    if (chonGoiY >= 0 && goiY[chonGoiY]) return chonMau(goiY[chonGoiY]);
    if (!t.includes("\n")) {
      const kq = xuLyLenh(t, { goTat: data.goTat, phieuMau: data.phieuMau, vietTat: data.vietTat });
      if (kq.loai === "dien") return dienLenh(kq);
      if (kq.loai === "chon_mau") {
        setChoChon(kq);
        setThongBaoLenh("Khớp nhiều mẫu, chọn một:");
        return;
      }
    }
    // Chữ đang gõ dở tên mẫu (còn gợi ý): không gửi AI. Một gợi ý thì điền luôn, nhiều gợi ý thì chọn sẵn dòng đầu
    if (goiY.length === 1) return chonMau(goiY[0]);
    if (goiY.length > 1) {
      setChonGoiY(0);
      setThongBaoLenh("Chọn một mẫu trong danh sách (mũi tên, Enter), hoặc gõ tiếp.");
      return;
    }
    setChoChon(null);
    if (!bridge) { setThongBaoLenh(`${KHONG_THAY_MAU} Trang trình diễn không gửi Trợ lý AI.`); return; }
    if (!canWrite) { setThongBaoLenh(`${KHONG_THAY_MAU} Lượt khám không ở trạng thái Đang khám nên chưa gửi Trợ lý AI.`); return; }
    setThongBaoLenh("");
    void checkAndExtract();
  }

  // Chữ từ micro chỉ vào ô này khi binding thuộc đúng lượt khám đang mở.
  useEffect(() => {
    if (!bridge) return;
    // binding.encounterId là mã lịch hẹn (khóa mở lượt), không phải record.id: so theo phiên ghi âm thuộc hồ sơ đang mở.
    bridge.setTextSink((source, chunk) => {
      if (bridge.latest().record.recording_sessions.some((item) => item.id === source.recordingSessionId)) appendRef.current(chunk, source.recordingSessionId);
    });
    return () => bridge.setTextSink(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounterId]);

  const hasPendingText = text.trim().length > 0 && !reviewed;
  useEffect(() => { bridge?.setPendingText(hasPendingText); }, [bridge, hasPendingText]);

  /** Phiên đang làm việc: phiên mới nhất chưa bị bỏ. Chưa có thì tạo một phiên nhập tay ngay khi cần. */
  async function ensureBinding(): Promise<TranscriptBinding> {
    if (!bridge) throw new Error("Chưa mở lượt khám.");
    let latest = bridge.latest().record;
    let session = latest.recording_sessions.filter(usable).sort((a, b) => a.sequence - b.sequence).at(-1);
    if (session && OPEN_STATES.includes(session.state)) throw new Error("Hãy dừng ghi âm trước khi kiểm tra nội dung.");
    if (!session) session = await bridge.createManualSession();
    latest = bridge.latest().record;
    session = latest.recording_sessions.find((item) => item.id === session!.id) ?? session;
    const key = `${session.id}:${session.content_revision}`;
    if (session.content_revision < 1 || session.content_state !== "awaiting_review" || usedRevisions.current.has(key)) {
      const updated = await recordingApi.content({ encounter_id: latest.id, session_id: session.id, expected_revision: latest.revision, content_revision: session.content_revision, client_request_id: crypto.randomUUID(), action: "invalidate" });
      bridge.publish(updated);
      session = updated.record.recording_sessions.find((item) => item.id === session!.id)!;
    }
    usedRevisions.current.add(`${session.id}:${session.content_revision}`);
    return { encounter_id: session.encounter_id, recording_session_id: session.id, generation: session.generation, content_revision: session.content_revision };
  }

  /** Máy chủ che (R1–R8, R10) → chốt chặn R11 → đồng ý R14. Qua thì lưu bản đã che vào phiên rồi tạo bản nháp; bị chặn thì dừng, không gửi AI. */
  async function checkAndExtract() {
    if (!text.trim() || loading || !bridge) return;
    invalidate();
    const request = ++sequence.current;
    setLoading(true);
    try {
      const target = await ensureBinding();
      if (request !== sequence.current) return;
      const result = await checkClinicalPrivacy(text, cheDoGuiDi(text, mode), target);
      if (request !== sequence.current) return;
      setCheck(result);
      if (result.status === "blocked" || !result.ticket) return;
      // Lưu bản đã che vào đúng phiên trước khi tạo bản nháp; chỉ sau xác nhận của server mới coi là đã lưu.
      const latest = bridge.latest().record;
      bridge.publish(await recordingApi.content({ encounter_id: latest.id, session_id: target.recording_session_id, expected_revision: latest.revision, content_revision: target.content_revision, client_request_id: crypto.randomUUID(), action: "attach_reviewed", transcript_ticket: result.ticket }));
      if (request !== sequence.current) return;
      setReviewed(true);
      const draft = await extractClinicalDraft(result.ticket, target);
      if (request !== sequence.current) return;
      // Áp thẳng vào phiếu trước, rồi mới hiện bản nháp: mục đề xuất chỉ còn phần chưa áp
      if (onKetQuaAi) {
        try {
          const kq = await onKetQuaAi(draft);
          // Đã áp vào phiếu thì luôn hiện kết quả và nút Hoàn tác, dù bác sĩ vừa gõ tiếp
          setKetQuaAp(null);
          setKetQuaAi(kq);
          if (request !== sequence.current) return;
        } catch (err) {
          if (request === sequence.current) setError(`${err instanceof Error ? err.message : "Chưa điền được vào phiếu."} Bác sĩ chọn từng đề xuất ở mục bên dưới.`);
        }
      }
      setExtraction(draft);
    } catch (err) {
      if (request === sequence.current) setError(err instanceof Error ? err.message : "Không tạo được bản nháp.");
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }

  const dirtyReason = dirty ? "Phiếu còn thay đổi chưa lưu. Hãy bấm Lưu phiếu rồi chọn các đề xuất để áp dụng." : null;

  const tieuDeKetQua = ketQuaAp
    ? [
        `Đã điền ${ketQuaAp.soO} ô`,
        ketQuaAp.soChiDinh > 0 ? `${ketQuaAp.soChiDinh} chỉ định` : "",
        ketQuaAp.soThuoc > 0 ? `${ketQuaAp.soThuoc} thuốc` : "",
      ].filter(Boolean).join(" · ")
    : "";

  return (
    <div className="flex flex-col gap-2.5 text-[13px]">
      {bridge && !canWrite && <p role="status" className="rounded-md bg-ef-nen px-3 py-2 text-xs text-ef-phu">Lượt khám không ở trạng thái Đang khám nên chưa ghi âm hoặc gửi Trợ lý AI. Đổi Trạng thái về Đang khám để làm tiếp.</p>}

      {/* Thu/mở giống mục "Tóm tắt buổi khám & ghi âm" (góp ý người dùng 30/11). Đóng thì chỉ ẩn, chữ đang gõ vẫn giữ */}
      <details open className="rounded-lg border border-ef-vien px-3 py-2">
        <summary className="cursor-pointer text-[13px] font-semibold text-ef-dam">Gõ mẫu, gõ tắt hoặc mô tả ca</summary>
        <div className="mt-2 flex flex-col gap-2.5">
          <div className="relative">
            <textarea
              id="o-tro-ly"
              aria-label="Gõ mẫu, gõ tắt hoặc mô tả ca"
              aria-autocomplete="list"
              aria-controls={goiY.length > 0 ? "goi-y-mau" : undefined}
              aria-activedescendant={chonGoiY >= 0 && goiY[chonGoiY] ? `goi-y-${goiY[chonGoiY].id}` : undefined}
              rows={text.includes("\n") || text.length > 70 || interim ? 5 : 2}
              value={interim ? noiChu(text, interim, noiTiepMic) : text}
              readOnly={dangNghe}
              onChange={(event) => { suaChu(event.target.value); setAnGoiY(false); setChonGoiY(-1); setThongBaoLenh(""); onBatDau("go", false); }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (goiY.length > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                  event.preventDefault();
                  const buoc = event.key === "ArrowDown" ? 1 : -1;
                  // Vòng qua -1 (chưa chọn) → 0 … n-1 → -1
                  setChonGoiY((i) => {
                    const next = i + buoc;
                    return next < -1 ? goiY.length - 1 : next >= goiY.length ? -1 : next;
                  });
                  return;
                }
                if (event.key === "Escape" && goiY.length > 0) {
                  event.stopPropagation();
                  setAnGoiY(true);
                  setChonGoiY(-1);
                  return;
                }
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  guiDi();
                }
              }}
              placeholder="Vd: viêm họng cấp, sốt 38 · gõ tắt · hoặc kể ca bệnh. Enter để điền, Shift+Enter xuống dòng"
              className="w-full resize-y rounded-lg border border-ef-vien bg-white px-3 py-2 text-sm leading-6 text-ef-chu outline-none placeholder:text-ef-phu/80 focus:border-tim focus:ring-2 focus:ring-tim/20"
            />
            {goiY.length > 0 && (
              <ul id="goi-y-mau" role="listbox" aria-label="Mẫu phiếu khớp chữ đang gõ" className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-tim-vien bg-white py-1 shadow-lg">
                {goiY.map((mau, i) => (
                  <li
                    key={mau.id}
                    id={`goi-y-${mau.id}`}
                    role="option"
                    aria-selected={i === chonGoiY}
                    className={`cursor-pointer px-3 py-1.5 ${i === chonGoiY ? "bg-tim-nhat" : "hover:bg-ef-nen"}`}
                    onMouseDown={(event) => { event.preventDefault(); chonMau(mau); }}
                  >
                    <span className="font-medium text-ef-chu">{mau.ten}</span>
                    {mau.bi_danh.length > 0 && <span className="ml-1.5 text-xs text-ef-phu">{mau.bi_danh.slice(0, 3).join(", ")}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center gap-2">
            {ketQuaAp && (ketQuaAp.soO > 0 || ketQuaAp.soVang > 0 || ketQuaAp.soChiDinh + ketQuaAp.soThuoc === 0 || ketQuaAp.hoanTacDuocDong?.() !== false) && <>
              <span role="status" className="sr-only">{tieuDeKetQua}{ketQuaAp.soVang > 0 ? `, ${ketQuaAp.soVang} ô cần xem lại (tô vàng)` : ""}</span>
              <button type="button" className={NUT_LINK} title="Trả phiếu về như trước lần điền vừa rồi" onClick={() => { ketQuaAp.hoanTac(); setKetQuaAp(null); setThongBaoLenh("Đã hoàn tác lần điền vừa rồi."); }}>Hoàn tác lần điền</button>
            </>}
            <button type="button" className={`${NUT_GUI} ml-auto`} disabled={loading || !text.trim() || dangNghe || Boolean(bridge?.recordingActive)} onClick={guiDi}>
              {loading ? "Đang xử lý…" : "Điền"}
            </button>
          </div>

          {thongBaoLenh && <p role="status" className="text-xs text-ef-chu">{thongBaoLenh}</p>}
        </div>
      </details>
      {choChon && (
        <div className="flex flex-wrap gap-1.5">
          {choChon.cacMau.map((mau) => (
            <button key={mau.id} type="button" className={NUT_NHO} onClick={() => dienLenh(dungMau(mau, choChon.chiTiet, choChon.goTat, data.vietTat))}>
              {mau.ten}
            </button>
          ))}
        </div>
      )}
      {bridge && hasPendingText && !loading && <p className="text-xs text-ef-phu">Nội dung trong ô chưa gửi. Enter để gửi Trợ lý AI (máy chủ che thông tin nhận dạng trước), hoặc xóa trước khi chuyển lượt khám.</p>}

      {check?.status === "blocked" && <div role="alert" className="space-y-1 rounded-lg border border-ef-do/40 bg-ef-do-nhat px-3 py-2 text-xs text-ef-do">
        <p className="font-semibold">Chưa gửi AI: còn sót thông tin nhận dạng</p>
        <ul className="list-disc space-y-0.5 pl-4">{check.gate.reasons.map((item, index) => <li key={index}>{TEN_LY_DO_CHAN[item.reason] ?? item.reason}{item.excerpt ? <>: <code className="break-all rounded bg-white px-1">{item.excerpt}</code></> : null}</li>)}</ul>
        <p>Hệ thống không tự che được phần này. Sửa nội dung trong ô rồi bấm lại.</p>
      </div>}
      {error && <p role="alert" className="rounded-md bg-ef-do-nhat px-3 py-2 text-xs text-ef-do">{error}</p>}

      {ketQuaAi && <div role="status" aria-label="Kết quả AI điền phiếu" className="space-y-1 rounded-lg border border-tim-vien bg-tim-nhat/40 px-3 py-2 text-xs text-ef-chu">
        <p className="font-semibold">
          {ketQuaAi.soO > 0 ? `Đã điền ${ketQuaAi.soO} ô` : "AI không có ô mới để điền"}
          {ketQuaAi.soDoan > 0 && <span className="text-ef-do"> · {ketQuaAi.soDoan} ô AI đoán, chưa nghe thấy</span>}
        </p>
        {ketQuaAi.soO > 0 && <p className="text-ef-phu">Ô tô vàng cần xem lại{ketQuaAi.soDoan > 0 ? "; ô viền đứt đỏ là AI đoán theo câu bình thường quen dùng" : ""}. Sửa ô thì thành &quot;đã sửa&quot;.</p>}
        {ketQuaAi.soChiDinh > 0 && <p className="text-ef-phu">AI thêm {ketQuaAi.soChiDinh} dòng chỉ định theo lời bác sĩ vào tab Chỉ định (mã do hệ thống khớp danh mục), chưa duyệt. Bác sĩ xem, sửa hoặc xoá trước khi In.</p>}
        {ketQuaAi.soThuoc > 0 && <p className="text-ef-phu">AI soạn nháp {ketQuaAi.soThuoc} dòng thuốc theo lời bác sĩ, thêm vào tab Đơn thuốc, chưa duyệt. Bác sĩ xem, sửa hoặc xoá trước khi In.</p>}
        {ketQuaAi.soThoiQuen > 0 && <p className="text-ef-phu">Tự điền {ketQuaAi.soThoiQuen} dòng chỉ định/thuốc anh/chị hay kê cho chẩn đoán này (tô vàng, chưa duyệt).</p>}
        {ketQuaAi.soBoQua > 0 && <p className="text-ef-phu">Bỏ qua {ketQuaAi.soBoQua} ô đã có chữ của bác sĩ.</p>}
        {ketQuaAi.soConLai > 0 && <p className="text-ef-phu">Còn {ketQuaAi.soConLai} đề xuất chưa áp (chỉ định dịch vụ, ô đã có chữ): mở &quot;Đề xuất khác của AI&quot; bên dưới.</p>}
        <div className="flex gap-3">
          {ketQuaAi.soO > 0 && <button type="button" className={NUT_LINK} onClick={ketQuaAi.xem}>Xem</button>}
          {(ketQuaAi.soO > 0 || (ketQuaAi.soChiDinh + ketQuaAi.soThuoc + ketQuaAi.soThoiQuen > 0 && ketQuaAi.hoanTacDuocDong?.() !== false)) && <button type="button" className={NUT_LINK} title="Trả các ô AI vừa điền về như trước" onClick={() => { ketQuaAi.hoanTac(); setKetQuaAi(null); setThongBaoLenh("Đã hoàn tác lần AI điền. Phiếu còn thay đổi chưa lưu: bấm Lưu để ghi vào hồ sơ."); }}>Hoàn tác</button>}
        </div>
      </div>}

      {bridge && extraction && <details className="rounded-lg border border-ef-vien px-3 py-2" aria-label="Bản nháp lâm sàng">
        <summary className="cursor-pointer font-semibold text-ef-chu">{onKetQuaAi ? "Đề xuất khác của AI và bản nháp" : "Bản nháp AI · bác sĩ chọn đề xuất"}</summary>
        <div className="mt-2 space-y-3">
        <p><span className="font-medium">Tóm tắt:</span> {extraction.draft.tom_tat || "Chưa có tóm tắt."}</p>
        {extraction.draft.phieu_kham.chan_doan.length > 0 && <div><h4 className="font-medium">Chẩn đoán được nhắc đến</h4><ul className="list-disc space-y-1 pl-5">{extraction.draft.phieu_kham.chan_doan.map((diagnosis, index) => <li key={index}>{diagnosis.giai_doan} · {diagnosis.vai_tro}: {diagnosis.mo_ta || "Chưa rõ mô tả"} ({diagnosis.muc_do_khang_dinh || "chưa rõ mức độ"})</li>)}</ul></div>}
        {(extraction.draft.phieu_kham.co_thuoc_dang_dung || extraction.draft.phieu_kham.thuoc_dang_dung.length > 0) && <div><h4 className="font-medium">Thuốc đang dùng</h4>{extraction.draft.phieu_kham.thuoc_dang_dung.length ? <ul className="list-disc space-y-1 pl-5">{extraction.draft.phieu_kham.thuoc_dang_dung.map((medication, index) => <li key={index}>{[medication.ten, medication.ham_luong, medication.cach_dung, medication.trang_thai].filter(Boolean).join(" · ") || "Thiếu chi tiết"}</li>)}</ul> : <p>Được nhắc đến nhưng chưa có chi tiết.</p>}</div>}
        {extraction.draft.phieu_kham.di_ung.trang_thai !== "chua_de_cap" && <p><span className="font-medium">Dị ứng:</span> {[extraction.draft.phieu_kham.di_ung.trang_thai, ...extraction.draft.phieu_kham.di_ung.loai, extraction.draft.phieu_kham.di_ung.mo_ta].filter(Boolean).join(" · ")}</p>}
        {extraction.draft.can_xem_lai.length > 0 && <div><h4 className="font-medium">Cần xem lại</h4><ul className="list-disc space-y-1 pl-5">{extraction.draft.can_xem_lai.map((issue, index) => <li key={`${issue.field_path}-${index}`}>{issue.mo_ta}</li>)}</ul></div>}
        <p className="text-xs text-ef-phu">AI chỉ soạn nháp dòng thuốc khi bác sĩ nói rõ (mã thuốc do danh mục gán). Bác sĩ xem, sửa hoặc xoá ở tab Đơn thuốc trước khi In.</p>
        {encounterId && <ClinicalChanges key={extraction.run_id} encounterId={encounterId} runId={extraction.run_id} latestRevision={() => bridge.latest().record.revision} blockedReason={dirtyReason} onDecided={(response) => { setExtraction(null); onDecided(response); }} />}
        </div>
      </details>}

      {/* Phần kỹ thuật dời khỏi màn chính (G1.7, 30/11): cách ghi nhận, câu mẫu, bản đã che R1–R14, bằng chứng */}
      <details className="rounded-lg border border-ef-vien px-3 py-2 text-xs">
        <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-ef-phu"><Settings className="size-3.5" aria-hidden /> Công cụ thử nghiệm</summary>
        <div className="mt-2 space-y-2.5">
          <p className="text-ef-phu">Ô trên nhận <strong>tên mẫu</strong> hoặc <strong>gõ tắt</strong> (điền ngay trên máy, không gửi đi) hoặc <strong>mô tả ca</strong>: máy chủ che thông tin nhận dạng (R1–R14) rồi mới tạo bản nháp AI; bác sĩ chọn từng đề xuất. Chữ từ micro luôn gửi Trợ lý AI.</p>
          {bridge && <fieldset className="space-y-1">
            <legend className="mb-1 font-semibold text-ef-chu">Cách ghi nhận</legend>
            <label className="mr-4 inline-flex items-center gap-1.5"><input type="radio" name="clinical-mode" checked={mode === "conversation"} onChange={() => { invalidate(); setMode("conversation"); }} /> Hội thoại</label>
            <label className="inline-flex items-center gap-1.5"><input type="radio" name="clinical-mode" checked={mode === "dictation"} onChange={() => { invalidate(); setMode("dictation"); }} /> Bác sĩ đọc</label>
          </fieldset>}
          {lyDoVaiTro && <p role="status" className="text-ef-phu">Tự phân vai: {lyDoVaiTro}</p>}
          {bridge && <div className="flex flex-wrap gap-x-3 gap-y-1">
            {hoiThoai && <button type="button" className={NUT_LINK} onClick={() => { setInput(hoiThoai.map(({ ai, cau }) => `${ai}: ${cau}`).join("\n")); onBatDau("noi", true); }}>Nạp hội thoại mẫu</button>}
            <button type="button" className={NUT_LINK} onClick={() => { setInput(MAU_HOI_THOAI); onBatDau("noi", true); }}>Thử hội thoại tổng hợp</button>
          </div>}
          {check && <section aria-label="Bản đã che" className="space-y-2 rounded-lg border border-tim-vien bg-tim-nhat/50 p-3">
            <h3 className="font-semibold text-ef-chu">{check.status === "passed" ? "Bản đã che (nội dung gửi AI)" : "Bản đã che (chưa gửi AI)"}</h3>
            <BanDaChe text={check.preview} />
            <p className="text-ef-phu">Đã che: {RULES.filter((rule) => check.counts[rule] > 0).map((rule, index) => <span key={rule}>{index > 0 && " · "}<abbr title={TEN_RULE[rule]} className="no-underline">{rule} × {check.counts[rule]}</abbr></span>)}{RULES.every((rule) => check.counts[rule] === 0) && (check.auto_masked.length ? "không có mục nào theo R1–R8" : "không có mục nào")}</p>
            {check.auto_masked.length > 0 && <div role="status" className="text-ef-phu">
              <p>Tự che thêm {check.auto_masked.length} mục còn sót (không cần sửa tay):</p>
              <ul className="list-disc space-y-0.5 pl-4">{check.auto_masked.map((item, index) => <li key={index}>{TEN_LY_DO_CHAN[item.reason] ?? item.reason}{item.excerpt ? <>: <code className="break-all rounded bg-white px-1">{item.excerpt}</code></> : null}</li>)}</ul>
            </div>}
            <p className="text-ef-phu">{check.dong_y.trang_thai ? <>Đồng ý AI: <Check className="inline size-[1em] align-[-0.125em]" /> (lúc tiếp đón, {gioVN(check.dong_y.luc)})</> : <>Đồng ý AI: <X className="inline size-[1em] align-[-0.125em]" /> — chỉ chạy bộ tách trên máy chủ</>}</p>
            <p className="text-ef-phu">{nhanNer(check.ner)}</p>
            {privacyReviewRisks(check.preview).includes("rare_disease_review") && <p role="status" className="text-ef-phu">Có nhắc bệnh hiếm: tuổi, giới, thời điểm và bệnh hiếm ghép lại vẫn có thể nhận ra người bệnh; hệ thống không tự xóa chẩn đoán.</p>}
          </section>}
          {extraction && extraction.draft.bang_chung.length > 0 && <div><p className="font-semibold text-ef-chu">Bằng chứng trích từ nội dung đã lọc</p><ul className="mt-1 list-disc space-y-1 pl-5">{extraction.draft.bang_chung.map((evidence, index) => <li key={`${evidence.field_path}-${index}`}><span className="text-ef-phu">{evidence.field_path}: </span>“{evidence.trich_doan}”</li>)}</ul></div>}
          {!bridge && <p className="text-ef-phu">Trang trình diễn không có lượt khám thật: chỉ điền mẫu và gõ tắt, không ghi âm, không gửi Trợ lý AI.</p>}
        </div>
      </details>

      {/* Nút Ghi âm dời vào mục này (30/11, góp ý người dùng). Mục đóng thì nội dung chỉ ẩn, ghi âm vẫn chạy */}
      <details className="rounded-lg border border-ef-vien px-3 py-2">
        <summary className="cursor-pointer text-[13px] font-semibold text-ef-dam">Tóm tắt buổi khám &amp; ghi âm</summary>
        <div className="mt-2 space-y-2">
          {bridge && canWrite && (
            <div>
              <MicButton
                onStart={() => { setDangGhi(true); setLyDoVaiTro(""); onBatDau("noi", false); }}
                onInterim={setInterim}
                onGiongBacSi={(speaker) => { giongBacSiRef.current = speaker; }}
                onText={(chunk, source) => { if (source) bridge.routeText(source, chunk); }}
                beforeStart={bridge.beforeStart}
                onCaptureReady={bridge.onCaptureReady}
                onCaptureFailed={bridge.onCaptureFailed}
                onStopRequest={() => { void bridge.stopAndSave().catch((cause) => setError(cause instanceof Error ? cause.message : "Không dừng được ghi âm.")); }}
                onStop={() => { ketThucGhi(); void bridge.stopAndSave().catch(() => undefined); }}
              />
            </div>
          )}
          {tomTatGhiAm}
        </div>
      </details>
    </div>
  );
}
