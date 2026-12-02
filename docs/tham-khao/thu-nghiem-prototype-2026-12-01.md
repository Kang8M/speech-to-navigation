# Buổi thử prototype với điều dưỡng TMH – 01/12/2026

Tóm tắt từ bản ghi âm buổi thử, đã làm sạch: không có tên người, không có thông tin bệnh nhân thật. Bản gốc (có tên) để ở `temp-1/test-1-12/`. Mục "Đối chiếu với code" do người phát triển kiểm lại ngày 02/12.

## Bối cảnh

- Phòng khám TMH. Một **điều dưỡng đóng vai bác sĩ**, tự thao tác trên prototype. Người phát triển hướng dẫn và đóng vai bệnh nhân.
- Mục tiêu: xem gợi ý và tự điền có rút ngắn được 7–8 phút nhập liệu mỗi ca 20 phút (số đo ở các tuần trước) không, và tìm chỗ sai nghiệp vụ.
- Chỉ thử **2 ca giả** (không đủ 5 ca GL-01…05 như kịch bản), **không so A/B** với cách làm hiện tại, **không ghi số đo thời gian hay số lần bấm**. Kết quả dưới đây là định tính.
  - Ca 1, viêm thanh quản: khàn tiếng 2 tuần, dị ứng tôm. Dùng để làm quen: chọn mẫu, sửa bệnh sử, chọn dị ứng, kê đơn, chỉ định nội soi TMH.
  - Ca 2, viêm mũi họng cấp: ho, sổ mũi, đau họng 3 ngày, không sốt; tiền sử ho mạn; đang tự uống paracetamol. Chạy trọn luồng từ đầu đến cuối.

## Góp ý theo phần

| Phần | Góp ý | Đối chiếu với code (02/12) |
|---|---|---|
| Mẫu và chữ mờ Tab | Mẫu do người phát triển tự soạn nên lệch nhiều so với ca; gần như không dùng được Tab | Đúng. Hướng xử lý nằm trong kế hoạch "AI điền theo phong cách bác sĩ" (bước 1 đã có, mặc định tắt) |
| Mẫu và chữ mờ Tab | Bấm Enter đôi khi chèn lời dặn không mong muốn | Chưa tái hiện |
| Tạo phiếu | Tạo phiếu chậm, người thử đoán do bộ bấm giờ | Chưa đo. Bộ bấm giờ vừa đổi ở commit `b7e3836` (bấm từ lúc mở phiếu) |
| Dị ứng | Dị ứng do điều dưỡng đã hỏi ở bước đánh giá ban đầu phải tự sang phiếu bác sĩ | Hiện chỉ lấy dị ứng từ lần khám cũ (`src/shared/eform/dien-phieu.ts`), chưa lấy từ đánh giá ban đầu hôm nay |
| Thuốc đang dùng | Chọn "NB có" mà không hiện ô nhập tên thuốc | Thiếu: `thuoc_dang_dung` chỉ là nút chọn (`src/client/eform/EformForm.tsx`) |
| Khám toàn thân, bộ phận | EMR thật có danh sách mô tả để tích chọn nhanh; prototype bắt gõ tay | Thiếu |
| ICD | Chọn chẩn đoán ban đầu rồi, ô ICD bên dưới không tự điền, phải gõ lại | Thiếu: `icd_ban_dau` và `icd_ra_vien` tách rời |
| Cận lâm sàng | Chưa có kết quả mẫu (công thức máu, CRP, chẩn đoán hình ảnh); nút "Lấy kết quả từ hệ thống ngoài" chỉ là vỏ | Đúng |
| Đơn thuốc | Không tự tính tổng số lượng từ liều/ngày và số ngày | **Đã có** nhưng chỉ hiện là chữ mờ trong ô Tổng SL (`src/client/eform/DonThuocTab.tsx`), người thử tưởng là chưa có |
| Đơn thuốc | Mẫu chèn sẵn 2 thuốc, phải bấm X xoá; nên để ở khu gợi ý bên cạnh cho bác sĩ chọn | Cần kiểm lại sau commit `87de06b` (gợi ý theo chẩn đoán mặc định ẩn) |
| Chỉ định | **100% ca phải có chỉ định "Khám bệnh"** (hoặc nội soi) tại phòng bác sĩ để chuyển sang thu phí. Người phát triển trước đó hiểu là ca không cận lâm sàng thì bỏ qua chỉ định | Thiếu chỉ định mặc định. Đây là lỗi nghiệp vụ quan trọng nhất |
| Môi trường | Bộ gõ tiếng Việt bị tắt trên máy không phải Windows | Không phải lỗi prototype. Lần sau thử trên Windows hoặc cài sẵn bộ gõ |

## Ý tưởng được đón nhận nhất: trợ lý tra cứu

Người phát triển mô tả một hộp chat nổi trên mọi màn hình EMR, gõ câu tự nhiên để tìm hồ sơ, xem lịch sử khám, kiểm tra tồn kho thuốc. Điều dưỡng rất hào hứng: hằng ngày phải kiểm tra bệnh nhân đã làm xét nghiệm cố định (ví dụ nhóm máu) chưa, hiện phải qua nhiều màn hình tìm theo PID. Lưu ý: đây mới là mô tả miệng, prototype chưa có.

Điều dưỡng lo công cụ mới chỉ tra được dữ liệu từ ngày áp dụng. Người phát triển giải thích các phần mềm của bệnh viện đều đọc từ kho dữ liệu tập trung, nên nếu được cấp quyền tích hợp thì tra được cả lịch sử cũ (chưa kiểm chứng).

## Ghi âm hội thoại rồi tự điền

Điều dưỡng cho rằng hướng này tốt hơn gõ mẫu vì bác sĩ chỉ cần đọc lại và sửa. Người phát triển cho rằng sai lệch trong phòng khám thật còn cao và chưa thử được với bệnh nhân thật. Khớp với ý 2 của bác sĩ ngày 11/11 ([phan-hoi-bac-si-prototype-2026-11-11.md](phan-hoi-bac-si-prototype-2026-11-11.md)).

## Vướng ở mức sản phẩm

- **Mỗi ca mỗi khác:** 10 ca viêm mũi họng cấp trong ngày có tổ hợp triệu chứng khác nhau (người chỉ ho sổ mũi, người sốt, ngạt mũi, dịch xanh đặc, khò khè). Đổ cả đoạn văn mẫu mà bác sĩ phải rà và xoá nhiều thì không nhanh hơn gõ mới hay gõ tắt.
- **Học theo ca gần nhất chưa đủ:** lấy bản sửa của ca thứ 9 làm mẫu cho ca thứ 10 sẽ lệch khi ca 10 lại giống ca 1. Có lưu bản cũ để tải lại nhưng chọn mẫu theo ngữ cảnh chưa linh hoạt.
- **Khởi động lạnh:** cần bác sĩ dùng đủ nhiều mới học được văn phong riêng. Điều dưỡng gợi ý thử tiếp với một bác sĩ thích công nghệ để có dữ liệu ban đầu.

## Việc cần làm (xếp theo ưu tiên)

**Cao, lỗi nghiệp vụ hoặc thiếu trường:**
1. Chỉ định "Khám bệnh" có sẵn ở mọi ca.
2. "Thuốc đang dùng: NB có" thì mở ô nhập tên thuốc.
3. Chẩn đoán ban đầu tự điền xuống ô ICD bên dưới.
4. Tổng số lượng thuốc hiện thành giá trị thật thay vì chữ mờ.
5. Dị ứng lấy từ đánh giá ban đầu của điều dưỡng.

**Trung bình, trải nghiệm:**
6. Danh sách tích chọn nhanh cho khám toàn thân và khám bộ phận, giống EMR.
7. Enter/Tab không chèn câu gợi ý khi bác sĩ chỉ muốn xuống dòng.
8. Đo và sửa độ chậm khi tạo phiếu.
9. Thuốc theo mẫu đưa vào khu gợi ý bên cạnh, không chèn thẳng vào đơn.

**Định hướng:**
10. Gợi ý theo từng triệu chứng hoặc cụm câu thay vì đổ cả đoạn; chọn mẫu theo nhiều ca chứ không chỉ ca gần nhất.
11. Cân nhắc làm thử trợ lý tra cứu (dữ liệu giả).
12. Vòng thử sau: có bác sĩ thật, đủ 5 ca, có so A/B và ghi số đo thời gian, số lần bấm.
