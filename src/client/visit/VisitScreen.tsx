"use client";

import Link from "next/link";
import { ChevronDown, ChevronLeft, Ellipsis } from "lucide-react";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { openAppointment, resetAppointment } from "@/client/clinic/api";
import { ClinicDialog } from "@/client/clinic/ClinicDialog";
import { openHref, openReasonText } from "@/client/clinic/open-appointment";
import { StatusBadge } from "@/client/clinic/status";
import { formatClinicDate, formatClinicDateTimeLenient, formatClinicTime } from "@/shared/clinic/format";
import { dashboardHref, eformHref, visitHref } from "@/shared/clinic/links";
import { NHOM_PHIEU, PHIEU_KHAM_NGOAI_TRU } from "@/shared/clinic/loai-phieu";
import { toClinicDate } from "@/shared/clinic/schedule";
import type { VisitData } from "@/shared/clinic/types";
import { priorVisitLine } from "@/shared/clinic/visit";
import { ThanhBenhNhan } from "@/client/chung/ThanhBenhNhan";
import { TroLyNgoai } from "@/client/tro-ly-ngoai/TroLyNgoai";
import type { HanhDong, NguCanhLenh } from "@/shared/tro-ly-ngoai/lenh";
import { PopupMenu } from "./PopupMenu";

const BTN_PRIMARY =
  "rounded-sm border border-emr-blue bg-emr-blue px-3 py-1 text-[13px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-100 disabled:text-muted";
const BTN_PLAIN =
  "rounded-sm border border-gray-300 bg-white px-3 py-1 text-[13px] text-ink hover:bg-soft disabled:cursor-wait disabled:opacity-60";
const MENU_ITEM =
  "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[13px] text-ink hover:bg-soft focus-visible:bg-soft focus-visible:outline-none disabled:cursor-not-allowed disabled:text-muted disabled:hover:bg-transparent";

interface Props {
  data: VisitData;
  returnTo: string;
}

/** Màn lượt khám: thanh bệnh nhân, giờ hẹn và lý do, danh sách phiếu của lượt, nút Tạo phiếu và menu thao tác. */
export function VisitScreen({ data, returnTo }: Props) {
  const router = useRouter();
  const { item, bar, record, prior_visit } = data;
  const { appointment } = item;
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");

  // Chỉ mở được khi lịch đủ điều kiện, hoặc đã có phiếu (mở lại phiếu đó, vẫn một hồ sơ cho mỗi lượt).
  const canCreate = record !== null || item.can_open;
  const blockedReason = !canCreate ? openReasonText(item.open_reason) : "";

  async function createForm() {
    if (record !== null) {
      router.push(eformHref(record.id));
      return;
    }
    setCreating(true);
    setCreateError("");
    try {
      const { encounter_id } = await openAppointment(appointment.id);
      router.push(openHref(encounter_id));
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : "Không mở được phiếu khám.");
      setCreating(false);
    }
    // Thành công: giữ trạng thái đang mở cho tới khi trang chuyển, tránh bấm lại.
  }

  async function doReset() {
    setResetting(true);
    setResetError("");
    try {
      await resetAppointment(appointment.id);
      setConfirmReset(false);
      router.refresh();
    } catch (cause) {
      setResetError(cause instanceof Error ? cause.message : "Không làm lại được ca này.");
    } finally {
      setResetting(false);
    }
  }

  const nguCanh = (): NguCanhLenh => ({
    trang: "luot",
    homNay: toClinicDate(new Date().toISOString()),
    ngayDangXem: toClinicDate(appointment.starts_at),
    cacCa: [],
  });
  const thucHien = (h: HanhDong): string | void => {
    switch (h.loai) {
      case "tao_phieu":
        if (!canCreate) return blockedReason;
        return void createForm();
      case "mo_phieu":
        if (record === null) return "Lượt này chưa có phiếu. Gõ “tạo phiếu” để tạo.";
        return router.push(eformHref(record.id));
      case "ve_lich":
        return router.push(returnTo);
      case "lam_lai_ca":
        setResetError("");
        return setConfirmReset(true);
      case "den_ngay":
        return router.push(dashboardHref(h.ngay, "list"));
      case "doi_kieu_xem":
        return router.push(dashboardHref(toClinicDate(appointment.starts_at), h.kieu));
      case "lam_moi":
        return router.refresh();
      case "mo_ca":
        return router.push(visitHref(h.id));
    }
  };

  return (
    <>
    <ThanhBenhNhan
      hoTen={bar.full_name}
      gioiTinh={bar.gender}
      tuoi={bar.age_label || undefined}
      pid={bar.patient_id}
      diUng={bar.allergy}
      sinhHieu={bar.vitals_line}
    />
    <main className="mx-auto w-full max-w-5xl space-y-3 px-4 pb-6 pt-3">
      <Link href={returnTo} className="inline-flex items-center gap-0.5 text-[13px] text-primary hover:underline">
        <ChevronLeft size={16} aria-hidden="true" />
        Lịch khám
      </Link>

      <section aria-label="Lượt khám" className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[16px] font-bold tabular-nums text-emr-navy">{formatClinicTime(appointment.starts_at)}</span>
          <span className="text-[14px] text-ink">{appointment.content}</span>
          <StatusBadge item={item} />
        </div>
        {prior_visit !== null && (
          <p className="text-[13px] text-muted">{priorVisitLine(prior_visit.date, prior_visit.summary)}</p>
        )}
      </section>

      <section aria-label="Phiếu của lượt khám" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-emr-navy">Phiếu của lượt khám</h2>
          <div className="flex items-center gap-2">
            <PopupMenu
              label={
                <span className="inline-flex items-center gap-1">
                  Tạo phiếu
                  <ChevronDown size={14} aria-hidden="true" />
                </span>
              }
              buttonClassName={BTN_PRIMARY}
              alignRight
            >
              <>
                  {NHOM_PHIEU.map((nhom, i) => (
                    <Fragment key={nhom.id}>
                      <p
                        className={`px-3 pb-0.5 pt-2 text-xs font-semibold uppercase tracking-wide text-muted ${i > 0 ? "mt-1 border-t border-gray-200" : ""}`}
                      >
                        {nhom.ten}
                      </p>
                      {nhom.phieu.map((phieu) => {
                        const usable = phieu.sanSang && phieu.id === PHIEU_KHAM_NGOAI_TRU && canCreate && !creating;
                        return (
                          <button
                            key={phieu.id}
                            type="button"
                            role="menuitem"
                            disabled={!usable}
                            onClick={() => void createForm()}
                            className={MENU_ITEM}
                          >
                            <span>{phieu.ten}</span>
                            {!phieu.sanSang && <span className="shrink-0 text-xs text-muted">Sắp có</span>}
                          </button>
                        );
                      })}
                    </Fragment>
                  ))}
                </>
            </PopupMenu>
            <PopupMenu
              label={<Ellipsis size={18} aria-hidden="true" />}
              ariaLabel="Thao tác khác"
              buttonClassName="rounded-sm px-2 py-1 text-[16px] leading-none text-muted hover:bg-soft"
              alignRight
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setResetError("");
                  setConfirmReset(true);
                }}
                className={MENU_ITEM}
              >
                Làm lại ca này
              </button>
            </PopupMenu>
          </div>
        </div>

        {blockedReason !== "" && <p className="text-xs text-muted">{blockedReason}</p>}
        {createError !== "" && (
          <p role="alert" className="text-xs text-[#a02622]">
            {createError}
          </p>
        )}
        {creating && (
          <p role="status" className="text-xs text-muted">
            Đang mở phiếu…
          </p>
        )}

        {record === null ? (
          <p className="border border-dashed border-gray-300 bg-white px-3 py-4 text-[13px] text-muted">Chưa có phiếu</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-gray-300 bg-white px-3 py-1.5">
            <span className="text-[14px] font-semibold text-ink">Phiếu khám ngoại trú</span>
            <StatusBadge item={item} />
            {record.updated_at !== null && (
              <span className="text-xs text-muted">Sửa lần cuối {formatClinicDateTimeLenient(record.updated_at)}</span>
            )}
            <Link href={eformHref(record.id)} className={`${BTN_PRIMARY} ml-auto`}>
              Tiếp tục
            </Link>
          </div>
        )}
      </section>

      <ClinicDialog open={confirmReset} title="Làm lại ca này?" onClose={() => !resetting && setConfirmReset(false)}>
        <div className="space-y-3 text-[13px] text-ink">
          <p>
            Đưa lượt khám của <strong>{bar.full_name}</strong> ({formatClinicDate(toClinicDate(appointment.starts_at)).slice(0, 5)}{" "}
            {formatClinicTime(appointment.starts_at)}) về như chưa khám: phiếu trở lại trống, trạng thái về chờ khám.
          </p>
          <p className="text-muted">Nội dung phiếu hiện có được chuyển vào thư mục lưu trữ trên máy, không bị xóa.</p>
          {resetError !== "" && (
            <p role="alert" className="border border-[#c9302c]/50 bg-[#fdeceb] px-3 py-2 text-[#a02622]">
              {resetError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={BTN_PLAIN} disabled={resetting} onClick={() => setConfirmReset(false)}>
              Hủy
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={() => void doReset()}
              className="rounded-sm border border-[#a02622] bg-[#c9302c] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#a02622] disabled:cursor-wait disabled:opacity-60"
            >
              {resetting ? "Đang làm lại…" : "Làm lại ca này"}
            </button>
          </div>
        </div>
      </ClinicDialog>
    </main>
    <TroLyNgoai nguCanh={nguCanh} thucHien={thucHien} />
    </>
  );
}
