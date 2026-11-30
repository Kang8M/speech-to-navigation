import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { VisitScreen } from "@/client/visit/VisitScreen";
import { safeReturnTo } from "@/shared/clinic/links";
import { getClinicActor } from "@/server/clinic/demo-actor";
import { ClinicHttpError } from "@/server/clinic/errors";
import { assertLocalDemoPage } from "@/server/clinic/page-guard";
import { loadVisit } from "@/server/clinic/visit";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Lượt khám" };

function first(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v === undefined || v === "" ? undefined : v;
}

/** Màn lượt khám: dữ liệu và quyền do server quyết định theo mã lịch; chỉ xem, không tạo hồ sơ. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ appointmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  assertLocalDemoPage(await headers(), "/luot-kham");
  const { appointmentId } = await params;
  const returnTo = safeReturnTo(first((await searchParams).return_to));
  let data;
  try {
    data = loadVisit(getClinicActor(), appointmentId);
  } catch (error) {
    if (error instanceof ClinicHttpError && error.status === 404) notFound();
    throw error;
  }
  return <VisitScreen data={data} returnTo={returnTo} />;
}
