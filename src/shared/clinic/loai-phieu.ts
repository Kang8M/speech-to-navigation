// Danh sách loại phiếu của menu "Tạo phiếu" trên màn lượt khám (TMH). Mỗi lượt khám giai đoạn này chỉ có một hồ sơ,
// là Phiếu khám ngoại trú (eForm); các loại còn lại hiện mờ với nhãn "Sắp có" cho tới khi có màn riêng.

export interface LoaiPhieu {
  id: string;
  ten: string;
  /** true = tạo/mở được ngay. */
  sanSang: boolean;
}

export interface NhomPhieu {
  id: string;
  ten: string;
  phieu: LoaiPhieu[];
}

/** Mã loại phiếu duy nhất đang dùng được: phiếu khám ngoại trú (eForm). */
export const PHIEU_KHAM_NGOAI_TRU = "phieu-kham-ngoai-tru";

const sap = (id: string, ten: string): LoaiPhieu => ({ id, ten, sanSang: false });

/** Thứ tự hiển thị: nhóm "Khám & điều phối" đầu tiên, trong đó Phiếu khám ngoại trú đứng đầu. */
export const NHOM_PHIEU: readonly NhomPhieu[] = [
  {
    id: "kham-dieu-phoi",
    ten: "Khám & điều phối",
    phieu: [
      { id: PHIEU_KHAM_NGOAI_TRU, ten: "Phiếu khám ngoại trú", sanSang: true },
      sap("phieu-hoi-chan", "Phiếu hội chẩn"),
      sap("phieu-kham-vao-vien", "Phiếu khám vào viện (giấy nhập viện)"),
      sap("phieu-hen-tai-kham-chuyen-tuyen", "Phiếu hẹn tái khám & Giấy chuyển tuyến"),
    ],
  },
  {
    id: "can-lam-sang",
    ten: "Cận lâm sàng & thăm dò chức năng",
    phieu: [
      sap("phieu-noi-soi-tmh", "Phiếu nội soi Tai Mũi Họng"),
      sap("phieu-do-thinh-luc", "Phiếu đo thính lực"),
      sap("phieu-do-nhi-luong", "Phiếu đo nhĩ lượng & phản xạ cơ bàn đạp"),
      sap("phieu-oae-abr", "Phiếu đo âm ốc tai (OAE) / điện thính giác thân não (ABR)"),
      sap("phieu-tien-dinh-vng", "Phiếu thăm dò chức năng tiền đình (VNG)"),
      sap("phieu-cdha-xet-nghiem", "Phiếu chẩn đoán hình ảnh & xét nghiệm"),
    ],
  },
  {
    id: "thu-thuat",
    ten: "Thủ thuật & can thiệp tại chỗ",
    phieu: [
      sap("phieu-thu-thuat-tmh", "Phiếu chỉ định / thực hiện thủ thuật TMH"),
      sap("phieu-cam-ket-thu-thuat", "Phiếu cam kết thực hiện thủ thuật"),
    ],
  },
];

export function tatCaLoaiPhieu(): LoaiPhieu[] {
  return NHOM_PHIEU.flatMap((nhom) => nhom.phieu);
}
