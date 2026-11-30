import assert from "node:assert/strict";
import { test } from "node:test";
import { huongDan, hieuLenh, khoViDu, type CaTrongLich, type NguCanhLenh, type TrangTroLy } from "./lenh";

// 2026-11-30 là thứ Hai
const CA: CaTrongLich[] = [
  { id: "a1", gio: "08:00", ten: "Trần Văn Bình", pid: "BN-GIA-000", trangThai: "completed" },
  { id: "a2", gio: "08:30", ten: "Hoàng Thị Thử", pid: "BN-GIA-001", trangThai: "in_progress" },
  { id: "a3", gio: "09:15", ten: "Nguyễn Văn Mẫu", pid: "BN-GIA-002", trangThai: "scheduled" },
  { id: "a4", gio: "10:00", ten: "Lê Thu Hà", pid: "BN-GIA-003", trangThai: "scheduled" },
  { id: "a5", gio: "14:00", ten: "Phạm Minh Thử", pid: "BN-GIA-004", trangThai: "scheduled" },
  { id: "a6", gio: "14:00", ten: "Đỗ Thị Lan", pid: "BN-GIA-005", trangThai: "scheduled" },
];

function nc(trang: TrangTroLy = "lich", ngayDangXem = "2026-11-30", cacCa = CA): NguCanhLenh {
  return { trang, homNay: "2026-11-30", ngayDangXem, cacCa: trang === "lich" ? cacCa : [] };
}

function ngayCua(cau: string, ngayDangXem = "2026-11-30", trang: TrangTroLy = "lich"): string | null {
  const r = hieuLenh(cau, nc(trang, ngayDangXem));
  return r.loai === "lam" && r.hanhDong.loai === "den_ngay" ? r.hanhDong.ngay : null;
}

test("ngày tương đối, có/không dấu, viết tắt", () => {
  assert.equal(ngayCua("hôm nay"), "2026-11-30");
  assert.equal(ngayCua("HNAY"), "2026-11-30");
  assert.equal(ngayCua("xem lịch ngày mai"), "2026-12-01");
  assert.equal(ngayCua("ngay mai"), "2026-12-01");
  assert.equal(ngayCua("lịch hôm qua"), "2026-11-29");
  assert.equal(ngayCua("hqua"), "2026-11-29");
  assert.equal(ngayCua("ngày kia"), "2026-12-02");
  assert.equal(ngayCua("mốt"), "2026-12-02");
});

test("ngày trước/sau tính từ ngày đang xem", () => {
  assert.equal(ngayCua("ngày trước", "2026-12-05"), "2026-12-04");
  assert.equal(ngayCua("hôm trước", "2026-12-01"), "2026-11-30");
  assert.equal(ngayCua("ngày sau", "2026-12-31"), "2027-01-01");
  assert.equal(ngayCua("hôm sau", "2026-12-05"), "2026-12-06");
});

test("ngày d/m, d-m, d/m/y; thiếu năm lấy năm gần hôm nay nhất", () => {
  assert.equal(ngayCua("sang ngày 2/12"), "2026-12-02");
  assert.equal(ngayCua("2/12"), "2026-12-02");
  assert.equal(ngayCua("2-12"), "2026-12-02");
  assert.equal(ngayCua("02/12/2026"), "2026-12-02");
  assert.equal(ngayCua("ngày 5/1/2027"), "2027-01-05");
  assert.equal(ngayCua("ngày 5 tháng 1"), "2027-01-05");
});

test("ngày không hợp lệ", () => {
  for (const c of ["31/2", "ngày 30/2/2026", "0/5", "5/13"]) {
    const r = hieuLenh(c, nc());
    assert.equal(r.loai, "khong_hieu", c);
  }
  const r = hieuLenh("31/2", nc());
  assert.ok(r.loai === "khong_hieu" && r.loiBao.includes("31/02"));
});

test("thứ trong tuần", () => {
  assert.equal(ngayCua("thứ 3"), "2026-12-01");
  assert.equal(ngayCua("t3"), "2026-12-01");
  assert.equal(ngayCua("thứ ba"), "2026-12-01");
  assert.equal(ngayCua("thu 2"), "2026-11-30"); // hôm nay là thứ Hai
  assert.equal(ngayCua("thứ tư"), "2026-12-02");
  assert.equal(ngayCua("thứ 7"), "2026-12-05");
  assert.equal(ngayCua("chủ nhật"), "2026-12-06");
  assert.equal(ngayCua("cn"), "2026-12-06");
  assert.equal(ngayCua("thứ 3 tuần sau"), "2026-12-08");
  assert.equal(ngayCua("thứ 3 tuần trước"), "2026-11-24");
  const r = hieuLenh("xem lịch thứ 3", nc());
  assert.ok(r.loai === "lam" && r.loiBao === "Xem lịch Thứ ba, 01/12/2026");
});

test("ngày vẫn hợp lệ ở màn lượt khám", () => {
  assert.equal(ngayCua("xem lịch ngày mai", "2026-11-30", "luot"), "2026-12-01");
});

test("kiểu xem và làm mới", () => {
  for (const c of ["danh sách", "ds", "xem dạng danh sách"]) {
    assert.deepEqual(hieuLenh(c, nc()), { loai: "lam", hanhDong: { loai: "doi_kieu_xem", kieu: "list" }, loiBao: "Xem lịch dạng danh sách" }, c);
  }
  for (const c of ["theo giờ", "lịch theo giờ", "Xem theo giờ"]) {
    const r = hieuLenh(c, nc());
    assert.ok(r.loai === "lam" && r.hanhDong.loai === "doi_kieu_xem" && r.hanhDong.kieu === "calendar", c);
  }
  for (const c of ["làm mới", "tải lại", "Refresh", "cập nhật", "lam moi"]) {
    const r = hieuLenh(c, nc());
    assert.ok(r.loai === "lam" && r.hanhDong.loai === "lam_moi", c);
  }
});

function moCa(cau: string, trang: TrangTroLy = "lich"): string | null {
  const r = hieuLenh(cau, nc(trang));
  return r.loai === "lam" && r.hanhDong.loai === "mo_ca" ? r.hanhDong.id : null;
}

test("mở ca theo giờ", () => {
  for (const c of ["mở ca 8h30", "ca 8:30", "8 giờ 30", "8g30", "mo ca 8h30", "8h30"]) assert.equal(moCa(c), "a2", c);
  assert.equal(moCa("8h"), "a1");
  assert.equal(moCa("mở ca 9h15"), "a3");
  const r = hieuLenh("mở ca 8h30", nc());
  assert.ok(r.loai === "lam" && r.loiBao === "Mở ca 08:30 · Hoàng Thị Thử");
});

test("giờ 14:00 có hai ca thì cho chọn", () => {
  for (const c of ["14h", "2h chiều", "ca 14:00"]) {
    const r = hieuLenh(c, nc());
    assert.ok(r.loai === "chon_ca" && r.cacCa.map((x) => x.id).join() === "a5,a6", c);
  }
});

test("mở ca theo tên", () => {
  assert.equal(moCa("mở Hoàng Thị Thử"), "a2");
  assert.equal(moCa("mo hoang thi thu"), "a2");
  assert.equal(moCa("mở bệnh nhân Mẫu"), "a3");
  assert.equal(moCa("mở bn mau"), "a3");
  assert.equal(moCa("mở Lan"), "a6");
  assert.equal(moCa("mở Thu Hà"), "a4");
  assert.equal(moCa("mở bn Bình"), "a1");
});

test("tên gọi trùng nhiều ca thì chọn ca; tên gọi là từ cuối ưu tiên", () => {
  const r = hieuLenh("mở bn thu", nc());
  // "Thu" là từ cuối của không ai (Thử bỏ dấu = thu): a2, a5 là từ cuối, a4 là từ giữa
  assert.ok(r.loai === "chon_ca");
  assert.deepEqual(r.cacCa.map((x) => x.id), ["a2", "a5"]);
  assert.ok(r.loiBao.startsWith("Có 2 ca khớp “thu”"));
});

test("tên không khớp trọn từ thì không khớp", () => {
  const r = hieuLenh("mở Thuy", nc());
  assert.equal(r.loai, "khong_hieu");
  const r2 = hieuLenh("mở bn Th", nc());
  assert.equal(r2.loai, "khong_hieu");
});

test("mở ca theo PID, không phân biệt hoa thường", () => {
  assert.equal(moCa("mở BN-GIA-003"), "a4");
  assert.equal(moCa("bn-gia-002"), "a3");
  assert.equal(moCa("mở ca bn-gia-001"), "a2");
});

test("ca đang khám, ca tiếp theo", () => {
  assert.equal(moCa("ca đang khám"), "a2");
  assert.equal(moCa("mở ca đang khám"), "a2");
  assert.equal(moCa("ca tiếp theo"), "a3");
  assert.equal(moCa("ca kế"), "a3");
  const hetCa = hieuLenh("ca tiếp theo", nc("lich", "2026-11-30", [CA[0]]));
  assert.equal(hetCa.loai, "khong_hieu");
  const khongDang = hieuLenh("ca đang khám", nc("lich", "2026-11-30", [CA[2]]));
  assert.equal(khongDang.loai, "khong_hieu");
});

test("không có ca khớp: báo rõ và gợi ý ca có thật", () => {
  const r = hieuLenh("mở ca 7h45", nc());
  assert.ok(r.loai === "khong_hieu");
  assert.ok(r.loiBao.includes("Không có ca nào khớp “07:45”"));
  assert.ok(r.goiY.length > 0 && r.goiY.length <= 3);
  assert.ok(r.goiY.includes("mở ca 08:00"));
  const rt = hieuLenh("mở Phan Văn Zzz", nc());
  assert.ok(rt.loai === "khong_hieu" && rt.loiBao.includes("khớp"));
  const trong = hieuLenh("mở ca 8h30", nc("lich", "2026-11-30", []));
  assert.equal(trong.loai, "khong_hieu");
});

test("màn lượt khám: các lệnh", () => {
  const cases: [string, string][] = [
    ["tạo phiếu", "tao_phieu"], ["tạo phiếu khám", "tao_phieu"], ["mở phiếu khám mới", "tao_phieu"], ["khám", "tao_phieu"],
    ["mở phiếu", "mo_phieu"], ["tiếp tục", "mo_phieu"], ["phiếu mới nhất", "mo_phieu"], ["mở phiếu cũ", "mo_phieu"],
    ["về lịch khám", "ve_lich"], ["quay lại", "ve_lich"], ["về lịch", "ve_lich"], ["thoát", "ve_lich"],
    ["làm lại ca", "lam_lai_ca"], ["làm lại ca này", "lam_lai_ca"], ["reset ca", "lam_lai_ca"],
  ];
  for (const [cau, loai] of cases) {
    const r = hieuLenh(cau, nc("luot"));
    assert.ok(r.loai === "lam" && r.hanhDong.loai === loai, cau);
  }
  const r = hieuLenh("làm lại ca này", nc("luot"));
  assert.ok(r.loai === "lam" && r.loiBao.includes("hộp xác nhận") && r.loiBao.includes("chưa làm gì"));
});

test("lệnh sai trang", () => {
  const a = hieuLenh("tạo phiếu", nc("lich"));
  assert.ok(a.loai === "khong_hieu" && a.loiBao === "Tạo phiếu làm ở màn lượt khám: mở một ca trước, ví dụ “mở ca 8h30”.");
  for (const c of ["mở phiếu", "về lịch khám", "làm lại ca này"]) assert.equal(hieuLenh(c, nc("lich")).loai, "khong_hieu", c);
  for (const c of ["mở ca 8h30", "mở Hoàng Thị Thử", "ca đang khám", "8h30"]) {
    const b = hieuLenh(c, nc("luot"));
    assert.ok(b.loai === "khong_hieu" && b.loiBao.includes("Lịch khám"), c);
  }
});

test("giúp", () => {
  for (const c of ["giúp", "trợ giúp", "làm được gì", "bạn làm được gì?", "hướng dẫn", "?"]) {
    for (const t of ["lich", "luot"] as const) assert.equal(hieuLenh(c, nc(t)).loai, "giup", c);
  }
});

test("câu rỗng, câu không hiểu, gợi ý", () => {
  for (const t of ["lich", "luot"] as const) {
    const r = hieuLenh("   ", nc(t));
    assert.ok(r.loai === "khong_hieu" && r.goiY.length > 0 && r.goiY.length <= 3);
    assert.deepEqual(r.goiY, huongDan(t).viDu.slice(0, 3));
  }
  const x = hieuLenh("xyz abc", nc());
  assert.ok(x.loai === "khong_hieu" && x.goiY.length === 3);
  const y = hieuLenh("lịch ngày nào đó", nc());
  assert.ok(y.loai === "khong_hieu" && y.goiY.includes("xem lịch ngày mai"));
});

test("câu ví dụ trong huongDan và kho gợi ý đều hiểu được", () => {
  for (const t of ["lich", "luot"] as const) {
    const h = huongDan(t);
    assert.ok(h.viDu.length >= 4 && h.viDu.length <= 6 && h.viec.length > 0);
    for (const c of [...h.viDu, ...khoViDu(t)]) {
      const r = hieuLenh(c, nc(t));
      assert.ok(r.loai === "lam" || r.loai === "chon_ca", `${t}: “${c}” → ${r.loai}`);
    }
  }
});

test("chữ lẻ nay/mai/qua không bị hiểu là ngày khi câu không nói về lịch", () => {
  for (const cau of ["làm lại ca này đi", "tạo phiếu cho bệnh nhân này", "khám bệnh nhân này", "xóa ca này"]) {
    assert.equal(ngayCua(cau, "2026-11-30", "luot"), null, cau);
  }
  for (const cau of ["chị Mai", "đau quá"]) assert.equal(ngayCua(cau), null, cau);
  // Câu nói về lịch, hoặc chỉ có đúng chữ đó, vẫn là ngày
  assert.equal(ngayCua("xem lịch mai"), "2026-12-01");
  assert.equal(ngayCua("mai"), "2026-12-01");
  assert.equal(ngayCua("lịch qua"), "2026-11-29");
});

test("ngày d/m không ghi năm lấy năm gần hôm nay nhất", () => {
  assert.equal(ngayCua("xem lịch 2/1"), "2027-01-02");
  assert.equal(ngayCua("29/11"), "2026-11-29");
  assert.equal(ngayCua("15/6"), "2026-06-15");
  assert.equal(ngayCua("xem lịch 29/2"), null, "29/2 không có trong 2025–2027");
});
