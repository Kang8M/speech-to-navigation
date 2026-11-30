import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Link cũ `/dashboard`: Lịch khám nay là trang chủ `/`. Giữ nguyên query (?date=, ?view=). */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, v);
  }
  const qs = query.toString();
  redirect(qs === "" ? "/" : `/?${qs}`);
}
