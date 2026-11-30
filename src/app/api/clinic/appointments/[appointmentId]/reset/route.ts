// POST /api/clinic/appointments/[appointmentId]/reset: "Làm lại ca này", đưa lượt khám về như chưa khám.
// Hồ sơ được chuyển sang thư mục lưu trữ (không xóa). Chỉ máy local/demo, kiểm lại phạm vi bác sĩ và cơ sở ở server.
import { getClinicActor } from "@/server/clinic/demo-actor";
import { handleClinicRequest } from "@/server/clinic/http";
import { resetVisit } from "@/server/clinic/reset";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, ctx: { params: Promise<{ appointmentId: string }> }) {
  const { appointmentId } = await ctx.params;
  return handleClinicRequest(request, () => resetVisit(getClinicActor(), appointmentId));
}
