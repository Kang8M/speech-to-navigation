import { z } from "zod";
import { listSessions, saveSession } from "@/server/du-lieu/sessions";

const count = z.number().int().min(0);

const sessionSchema = z.object({
  kieu_nhap: z.enum(["go", "noi"]),
  tu_ca_mau: z.boolean(),
  ca_mau_id: z.string().max(100).nullable(),
  mau_id: z.string().max(100).nullable().default(null),
  provider: z.string().max(50),
  moc_bat_dau: z.enum(["mo_phieu", "go_chu"]).default("go_chu"),
  thoi_gian_giay: z.number().min(0),
  so_truong_ai_dien: count,
  so_truong_sua: count,
  so_truong_bo_sung: count,
  so_muc_danh_muc: count,
  so_muc_khop: count,
  so_muc_khong_khop: count,
  so_canh_bao: count,
  goi_y_tab: z.boolean().default(false),
  so_goi_y_hien: count.default(0),
  so_goi_y_nhan: count.default(0),
  so_goi_y_nhan_roi_sua: count.default(0),
  so_ky_tu_goi_y: count.default(0),
  so_ky_tu_go: count.default(0),
  giao_dien: z.enum(["gon", "cu"]).default("cu"),
  so_lan_bam_chuot: count.default(0),
  so_lenh_nhanh: count.default(0),
  so_o_lenh_nhanh: count.default(0),
  so_cho_vang: count.default(0),
  so_truong_doan: count.default(0),
});

export async function GET() {
  return Response.json(listSessions());
}

export async function POST(request: Request) {
  const parsed = sessionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Dữ liệu lượt thử không hợp lệ." }, { status: 400 });
  }
  return Response.json(saveSession(parsed.data), { status: 201 });
}
