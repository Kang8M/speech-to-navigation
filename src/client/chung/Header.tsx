"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MapPin, Settings } from "lucide-react";
import { PopupMenu } from "@/client/visit/PopupMenu";

// `cungNhom`: các đường dẫn con coi như đang ở mục này (lượt khám, phiếu khám, hồ sơ bệnh nhân đều đi từ Lịch khám).
const LICH_KHAM = { href: "/", label: "Lịch khám", cungNhom: ["/luot-kham", "/phieu-kham", "/benh-nhan"] };

// Các trang kỹ thuật, không phục vụ bác sĩ thao tác: dời vào nút ⚙ Công cụ thử nghiệm.
const TRANG_THU_NGHIEM = [
  { href: "/ket-qua", label: "Kết quả thử nghiệm" },
  { href: "/stt", label: "Thử nghiệm STT" },
  { href: "/giong-bac-si", label: "Giọng bác sĩ" },
  { href: "/demo-luong", label: "Demo luồng dữ liệu" },
];

const MUC_MENU =
  "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[13px] text-ink hover:bg-soft focus-visible:bg-soft focus-visible:outline-none";
const TIEU_DE_NHOM = "px-3 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted";

/** Mã lịch (từ đường dẫn) và mã hồ sơ (từ `?ho_so=`) cho mục "Thông tin kỹ thuật"; không có thì ẩn mục. */
function ThongTinKyThuat({ pathname }: { pathname: string }) {
  const hoSo = useSearchParams().get("ho_so");
  const maLich = /^\/luot-kham\/([^/]+)/.exec(pathname)?.[1] ?? null;
  if (!maLich && !hoSo) return null;
  return (
    <>
      <p className={`${TIEU_DE_NHOM} mt-1 border-t border-gray-200`}>Thông tin kỹ thuật</p>
      <dl className="space-y-0.5 px-3 pb-1 text-[12px] text-ink">
        {maLich && (
          <div className="flex gap-1">
            <dt className="text-muted">Mã lịch:</dt>
            <dd className="break-all tabular-nums">{decodeURIComponent(maLich)}</dd>
          </div>
        )}
        {hoSo && (
          <div className="flex gap-1">
            <dt className="text-muted">Mã hồ sơ:</dt>
            <dd className="break-all tabular-nums">{hoSo}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

interface Props {
  provider: string;
  doctorName: string;
  /** Dữ liệu giả: phòng khám cố định, chưa có nguồn thật. */
  room: string;
}

export function Header({ provider, doctorName, room }: Props) {
  const pathname = usePathname();
  const lichKhamActive =
    pathname === LICH_KHAM.href || LICH_KHAM.cungNhom.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const dangOTrangThuNghiem = TRANG_THU_NGHIEM.some((t) => pathname === t.href || pathname.startsWith(`${t.href}/`));

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-gray-300 bg-white px-4 py-2 text-ink print:hidden">
      <Link href="/" className="flex items-center gap-2.5" title="Về Lịch khám">
        <Image src="/logo-vinmec.png" alt="Vinmec" width={33} height={28} loading="eager" className="h-7 w-auto" />
        <span className="text-[15px] font-semibold text-emr-navy">Trợ lý điền bệnh án TMH</span>
      </Link>
      <nav aria-label="Điều hướng chính" className="flex gap-1">
        <Link
          href={LICH_KHAM.href}
          aria-current={lichKhamActive ? "page" : undefined}
          className={`rounded px-3 py-1 text-sm ${lichKhamActive ? "bg-soft font-semibold text-primary" : "hover:bg-soft"}`}
        >
          {LICH_KHAM.label}
        </Link>
      </nav>
      <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 text-[13px]">
          <strong className="font-semibold">{doctorName}</strong>
          <MapPin size={14} aria-hidden="true" className="text-emr-muc" />
          <span>{room}</span>
        </span>
        <span className="rounded border border-gray-200 px-1.5 py-px text-[11px] text-muted">Dữ liệu giả lập</span>
        <PopupMenu
          label={<Settings size={18} aria-hidden="true" />}
          ariaLabel="Công cụ thử nghiệm"
          title="Công cụ thử nghiệm"
          buttonClassName={`rounded p-1.5 hover:bg-soft ${dangOTrangThuNghiem ? "bg-soft text-primary" : "text-muted"}`}
          alignRight
        >
          <p className={TIEU_DE_NHOM}>Trang thử nghiệm</p>
          {TRANG_THU_NGHIEM.map((trang) => {
            const active = pathname === trang.href || pathname.startsWith(`${trang.href}/`);
            return (
              <Link
                key={trang.href}
                href={trang.href}
                role="menuitem"
                aria-current={active ? "page" : undefined}
                className={`${MUC_MENU} ${active ? "bg-soft font-semibold" : ""}`}
              >
                {trang.label}
              </Link>
            );
          })}
          <p className="mt-1 border-t border-gray-200 px-3 py-1.5 text-[13px]">
            Chế độ AI: <strong>{provider}</strong>
          </p>
          <Suspense fallback={null}>
            <ThongTinKyThuat pathname={pathname} />
          </Suspense>
          <p className={`${TIEU_DE_NHOM} mt-1 border-t border-gray-200`}>Giới thiệu</p>
          <p className="px-3 pb-2 text-[12px] text-muted">
            Prototype trợ lý điền bệnh án TMH. Dữ liệu giả lập, cơ sở mô phỏng.
          </p>
        </PopupMenu>
      </div>
    </header>
  );
}
