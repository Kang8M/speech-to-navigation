// Trợ lý ở trang ngoài (Lịch khám `/`, màn lượt khám `/luot-kham/...`): hiểu câu bác sĩ gõ theo quy tắc, chạy trên máy.
// Không gọi LLM, không gửi gì ra ngoài. Chỉ trả về việc cần làm; giao diện tự gọi thao tác sẵn có.
import type { ClinicDate, DisplayStatus } from "../clinic/types";
import type { DashboardView } from "../clinic/links";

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

/** Việc làm được và câu ví dụ theo trang. TODO(bước 1): bộ hiểu lệnh điền nội dung thật */
export function huongDan(trang: TrangTroLy): HuongDan {
  return trang === "lich"
    ? { viec: ["Mở ca theo giờ, tên hoặc PID", "Xem lịch ngày khác", "Đổi kiểu xem", "Làm mới"], viDu: ["mở ca 8h30", "xem lịch ngày mai", "làm mới"] }
    : { viec: ["Tạo hoặc mở phiếu khám", "Về Lịch khám", "Làm lại ca này (có hỏi lại)"], viDu: ["tạo phiếu", "về lịch khám"] };
}

/** Hiểu một câu bác sĩ gõ. TODO(bước 1): đây là bản tạm để giao diện nối trước, sẽ được thay bằng bộ quy tắc thật */
export function hieuLenh(cau: string, nc: NguCanhLenh): KetQuaTroLy {
  void cau;
  return { loai: "khong_hieu", loiBao: "Chưa hiểu câu này.", goiY: huongDan(nc.trang).viDu };
}
