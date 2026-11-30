# Cấu trúc dự án

Một app Next.js, nhưng code chia ba phần theo **nơi chạy**: giao diện (`src/client`), server (`src/server`), và phần dùng chung (`src/shared`). `src/app` chỉ là lớp định tuyến mỏng nối ba phần này lại. Vẫn một lệnh `npm run dev`, một cổng.

## Sơ đồ thư mục

```
src/
  app/                    Định tuyến Next: chỉ đọc request, gọi server, trả kết quả. Không chứa logic.
    page.tsx              /          nạp dữ liệu eForm (server) rồi đưa cho EformScreen (client); /eform chuyển về đây (next.config.ts)
    ket-qua/page.tsx      /ket-qua   đọc các lượt thử (server) rồi đưa cho ResultsView (client)
    api/extract/          POST: văn bản → nháp đã khớp danh mục (gọi server/ai/pipeline)
    api/asr/, api/asr/[id]/  nhận dạng giọng nói Zipformer (gọi server/ai/asr)
    api/sessions/         lưu, liệt kê số đo lượt thử (gọi server/du-lieu/sessions)
    benh-nhan/[patientId]/  /benh-nhan/:pid  hồ sơ bệnh nhân (server gọi clinic/service, giao diện ở client/patient)
    (lich-kham)/          /            Lịch khám theo ngày (?date=, ?view=list|calendar); page server gọi thẳng loadDashboard (nhóm route để loading/error chỉ áp cho trang này)
    dashboard/            /dashboard   chỉ chuyển hướng về / (giữ query) để link cũ còn chạy
    luot-kham/[appointmentId]/  /luot-kham/:mã lịch  màn lượt khám (server gọi clinic/visit.ts, giao diện ở client/visit)
    phieu-kham/           /phieu-kham  eForm (Phiếu khám ngoại trú), ?ho_so=<mã hồ sơ>
    api/clinic/           GET dashboard, appointments/[id], patients/[id]; POST appointments/[id]/open và /reset ("Làm lại ca này", chuyển hồ sơ sang data/clinical/da-lam-lai)
    layout.tsx, globals.css

  client/                 FE: chạy trên trình duyệt (component có "use client")
    api.ts                gọi /api/extract, /api/sessions (dùng kiểu trong shared/api.ts)
    visit/                màn lượt khám: VisitScreen, PopupMenu (menu Tạo phiếu và ⋯)
    dashboard/            trang Lịch khám (/): DashboardScreen, EncounterGroup, AppointmentList, DayCalendar
    clinic/status.tsx, AppointmentRow.tsx   nhãn/màu trạng thái và dòng ca khám dùng chung dashboard, bệnh nhân
    clinic/ClinicDialog, AppointmentDialog, AppointmentActions   popup lịch hẹn (dialog gốc) và link/nút thao tác
    clinic/api.ts         gọi /api/clinic/* (no-store, AbortSignal, kiểu trong shared/clinic/types.ts)
    patient/              trang /benh-nhan/[patientId]: PatientScreen, InsuranceSummary, EncounterHistory, history-controller.ts (hủy request cũ khi tải phiếu)
    chung/                component dùng được ở mọi trang (kieu-tro-ly.ts: hằng kiểu chung của các bong bóng Trợ lý)
      MicButton.tsx       nút micro: Web Speech hoặc Zipformer (gọi /api/asr)
      Header.tsx          thanh app (logo link về Lịch khám, BS + phòng, nút ⚙ Công cụ thử nghiệm: trang kỹ thuật, chế độ AI, thông tin kỹ thuật)
      ThanhBenhNhan.tsx   thanh bệnh nhân dính dùng chung cho eForm và màn lượt khám
    tro-ly-ngoai/         bong bóng Trợ lý ở Lịch khám và màn lượt khám (TroLyNgoai, dùng vỏ BongBong của eform)
    eform/                trang /phieu-kham (màn giống EMR + bong bóng Trợ lý góc dưới phải; Lưu ghi số đo lượt thử)
    ket-qua/              trang /ket-qua

  server/                 BE: chỉ chạy trên server (có import "server-only")
    ai/                   ← AI thật: LLM và nhận dạng giọng nói
      pipeline.ts         luồng chung cho /api/extract và scripts/eval.ts
      prompt.ts, schema.ts  sinh prompt và JSON schema từ config/forms/*.json
      llm/                mỗi nhà cung cấp một file: mock, rules, anthropic, openai, gemini
      asr.ts              phiên nhận dạng Zipformer + Silero VAD (gói native sherpa-onnx-node)
    clinic/               đọc lịch khám và hồ sơ bệnh nhân (chỉ đọc), sau cổng để cắm clinical của ưu tiên 1
      ports.ts            ClinicActor, EncounterRef, EncounterSource (cổng)
      fixture-source.ts, demo-actor.ts, guard.ts   adapter DEMO tạm: nguồn Encounter giả, actor cố định, guard localhost
      repository.ts, service.ts   đọc + validate data/clinic/, dựng DTO theo bác sĩ và cơ sở
      page-guard.ts       guard localhost cho page server (dùng lại assertLocalDemoRequest); áp cho /, /luot-kham/[mã lịch] và /benh-nhan/[patientId], có page-guard.test.ts
      errors.ts, http.ts  lỗi có mã HTTP, bọc GET (no-store)
    du-lieu/              đọc/ghi đĩa
      config.ts           nạp config/ và data/cases
      danh-muc.ts         ghép danh mục bệnh viện (data/catalog/) với danh mục thật (data/tham-khao/), ICD10; nhớ theo giờ sửa file
      eform.ts            nạp data/eform/ cho trang eForm
      sessions.ts         ghi/đọc data/sessions/

  shared/                 TypeScript thuần: chạy được ở trình duyệt, server và scripts
    api.ts                hợp đồng FE–BE: kiểu request/response của /api/*, hằng âm thanh ASR
    types.ts              FieldDef, FormConfig, Draft, CatalogItem...
    normalize.ts          bỏ dấu, chuẩn hóa, mở rộng viết tắt
    match.ts              khớp danh mục (Fuse.js): nơi DUY NHẤT gán mã dịch vụ/thuốc
    validate.ts           tính tổng số lượng thuốc
    metrics.ts            kiểu số đo lượt thử, tính trung bình, xuất CSV
    clinic/               DTO, schema, phép tính lịch (schedule.ts), thứ tự lịch sử khám (history.ts), giờ/ngày VN và nhãn thiếu dữ liệu, định dạng hồ sơ bệnh nhân (format.ts), chia nhóm và bố cục calendar (layout.ts), đường dẫn nội bộ an toàn (links.ts)
    tro-ly-ngoai/         lenh.ts: hiểu câu bác sĩ gõ ở trang ngoài theo quy tắc (không gọi LLM), trả việc cần làm
    eform/                logic trang eForm, gồm cả "AI" bằng rule (xem dưới) và đếm số đo lượt thử (do-luong.ts)

config/  data/  scripts/  models/  docs/   giữ nguyên ở gốc (dữ liệu, script, tài liệu)
```

## Chiều import

```
src/app ──► src/client ──► src/shared
   │                          ▲
   └──────► src/server ───────┘
```

| Thư mục | Được import | Không được import |
|---|---|---|
| `src/client` | `src/shared`, React, Next | `src/server` (gọi qua `/api/*`) |
| `src/server` | `src/shared`, Node, SDK LLM | `src/client` |
| `src/shared` | chỉ file trong `src/shared` và thư viện thuần (zod, fuse.js) | React, Next, `node:*`, `src/client`, `src/server` |
| `src/app` | cả ba | |

Hai lớp chặn:

- **`npm run lint`** báo lỗi ngay khi import sai chiều (luật `no-restricted-imports` trong `eslint.config.mjs`).
- **`import "server-only"`** ở đầu `server/ai/pipeline.ts`, `server/ai/llm/index.ts`, `server/ai/asr.ts` và các file trong `server/du-lieu/`: lỡ để một component client kéo theo các file này thì `next build` báo lỗi, API key không thể lọt xuống trình duyệt. Script ngoài Next (`npm run eval`) chạy bằng `tsx --conditions=react-server` để vượt qua dấu này.

## AI nằm ở đâu

Có hai loại "AI", đặt ở hai nơi khác nhau vì chạy ở hai nơi khác nhau:

| Loại | Thư mục | Chạy ở | Gồm |
|---|---|---|---|
| **AI thật** (gọi LLM, chạy model) | `src/server/ai/` | server | tách văn bản thành nháp (`pipeline.ts` → `llm/*`), nhận dạng giọng nói (`asr.ts`) |
| **AI bằng rule** (mock, không gọi LLM) | `src/shared/eform/` | trình duyệt (và server lúc nạp trang) | tóm tắt lịch sử (`tom-tat.ts`), gợi ý ICD10 (`icd.ts`), gợi ý mẫu câu (`mau-cau.ts`), gợi ý theo chẩn đoán (`goi-y.ts`) và theo thói quen từng bác sĩ (`thoi-quen.ts`), đổ kết quả AI vào phiếu (`dien-phieu.ts`); sửa chữ sau nhận dạng giọng nói ở `src/shared/giong-noi/sua-chu.ts` |

`src/server/ai/llm/rules.ts` cũng là rule nhưng nằm ở server vì nó là một "nhà cung cấp" của pipeline (dùng cho `mock` và `--rule-only`).

Muốn thay một tính năng rule bằng LLM thật (ví dụ tóm tắt lịch sử): viết hàm mới trong `src/server/ai/`, mở route `src/app/api/<ten>/route.ts`, thêm kiểu request/response vào `src/shared/api.ts`, thêm hàm gọi vào `src/client/api.ts`, rồi đổi component gọi hàm đó thay cho hàm rule. Giữ nguyên quy tắc: **mã danh mục chỉ do `src/shared/match.ts` gán**, không để LLM điền mã.

## Luồng chính

**Điền nháp (Trợ lý lâm sàng trong bong bóng của trang eForm):**
`TroLyAi.tsx` → `client/api.ts › goiAiDienNhap` → `POST /api/extract` → `server/ai/pipeline.ts › runPipeline` → `llm/index.ts` (chọn theo `LLM_PROVIDER`, kiểm tra zod, thử lại 1 lần) → bỏ trường không `ai_fill` → `shared/match.ts` gán mã → `shared/validate.ts` tính tổng → trả `PipelineResult`.

**Giọng nói Zipformer:** `MicButton.tsx` → `GET /api/asr` (chế độ) → `POST /api/asr` (mở phiên) → `POST /api/asr/[id]` mỗi 0,4 giây (PCM 16 kHz, nhận `{ chot, tam }`) → `DELETE /api/asr/[id]`. Mỗi câu chốt (cả Web Speech) đi qua `shared/giong-noi/sua-chu.ts › suaChu` trong `TroLyAi.tsx` với bảng `data.suaChu` (`config/sua-chu-giong-noi.json`) rồi mới vào ô nhập.

**Nạp trang eForm (`/phieu-kham`):** `src/app/phieu-kham/page.tsx` (server) đọc `?bs=` rồi gọi `server/du-lieu/eform.ts › loadEformData` (đọc `data/eform/`, gán mã cho bộ mẫu gợi ý, đọc `data/thoi-quen/<tài khoản>.json`) → truyền xuống `EformScreen` (client). Các gợi ý rule chạy trên trình duyệt với dữ liệu đó, không gọi API.

**Đo lượt thử:** `TroLyAi.tsx` báo `onBatDau` (gõ, bấm 🎤, bấm câu mẫu) → `EformScreen` ghi mốc giờ → bấm Lưu lần đầu sau khi dùng ô Lệnh nhanh hoặc AI điền (kèm `giao_dien`, `so_lenh_nhanh`, `so_o_lenh_nhanh`, `so_cho_vang`) → `shared/eform/do-luong.ts › demLuot` đếm → `client/api.ts › luuLuotThu` → `POST /api/sessions` → `server/du-lieu/sessions.ts` ghi `data/sessions/` → trang `/ket-qua` đọc lại.

**Trang Trình diễn (`/trinh-dien`, tạm ẩn từ 2026-11-12, `page.tsx` gọi `notFound()`):** `src/app/trinh-dien/page.tsx` gọi `server/du-lieu/trinh-dien.ts › loadTrinhDienData` (gồm `loadEformData`, đơn đã kê giả trong `data/eform/trinh-dien.json` được gán mã bằng `shared/match.ts`, nháp của câu mẫu chạy pipeline `mock` rồi đổ vào phiếu bằng `dienPhieu` ngay ở server) → `client/trinh-dien/TrinhDienScreen.tsx` (thanh chọn kiểu) → `EformScreen` với `kichBan` 1–4 (`trangThaiDau` dựng trạng thái mở phiếu; có `data.trinhDien` thì Lưu không ghi gì). Nháp kiểu 1 tính ở server chứ không ở trình duyệt, vì khi để component client tự tính lúc SSR, mã ICD ra khác trình duyệt và React báo lỗi hydration.

**Thói quen kê đơn (hiện chỉ đọc):** `server/du-lieu/eform.ts › loadEformData` gọi `server/du-lieu/thoi-quen.ts › docThoiQuen` để đọc `data/thoi-quen/<tài khoản>.json` vào `thoiQuen`. `GoiYTheoChanDoan` gọi `shared/eform/thoi-quen.ts › ghepGoiY` để đặt nhóm "Đơn anh/chị đã kê" lên trên bộ mẫu. Bấm Lưu chưa ghi thói quen: `client/api.ts › luuThoiQuen` và `POST /api/thoi-quen` còn đó nhưng chưa có chỗ gọi. `shared/eform/thoi-quen.ts › nhuMoiKhi` đã export nhưng chưa có chỗ gọi.

## Cái gì dùng lại được

| Thành phần | Ở đâu | Đang dùng ở | Dùng lại thế nào |
|---|---|---|---|
| Pipeline điền nháp | `server/ai/pipeline.ts` | `/api/extract`, `scripts/eval.ts` | Mọi màn mới cần "nói/gõ → nháp" gọi `goiAiDienNhap`, không viết pipeline riêng |
| Nhà cung cấp LLM | `server/ai/llm/*.ts` | pipeline | Mỗi provider là một hàm `LlmCall` (nhận `system`, `user`, `schema`, trả chuỗi JSON). Thêm provider: tạo file mới, đăng ký trong `PROVIDERS` của `llm/index.ts` |
| Trường AI tách từ JSON | `config/forms/*.json` + `server/ai/{prompt,schema}.ts` | pipeline, eval | Thêm trường chỉ sửa JSON: prompt, schema, mock và eval tự đổi theo. Muốn hiện trên eForm thì nối thêm trong `shared/eform/dien-phieu.ts` và `client/eform/` (giao diện eForm viết tay) |
| Khớp danh mục | `shared/match.ts` | pipeline, bộ mẫu gợi ý | Gán mã cho bất kỳ tên dịch vụ/thuốc nào (`matchCatalog`), tìm gần đúng (`searchCatalog`) |
| Chuẩn hóa tiếng Việt | `shared/normalize.ts` | match, rule, eval, eform | So khớp không dấu, mở rộng viết tắt theo `config/viet-tat.json` |
| Tính tổng | `shared/validate.ts` | pipeline, `DonThuocTab` | Tổng số lượng thuốc theo `config/canh-bao.json` |
| Nút micro | `client/chung/MicButton.tsx` | trang eForm | Chỉ cần `onStart`, `onText`; tự chọn Web Speech hay Zipformer. Tùy chọn `onStop` (báo dừng nghe) và `giaoDien` (lớp CSS, nhãn nút; eForm dùng nút lớn màu tím) |
| Số đo lượt thử | `shared/metrics.ts`, `shared/eform/do-luong.ts`, `/api/sessions` | trang eForm, `/ket-qua` | Màn mới muốn đo thì gửi `SessionInput` qua `luuLuotThu`; trang Kết quả tự hiện |
| Hợp đồng API | `shared/api.ts` | route + `client/api.ts` + `MicButton` | Đổi kiểu một chỗ, cả route và nơi gọi cùng báo lỗi nếu lệch |
| Nạp cấu hình | `server/du-lieu/config.ts` | các trang, route, eval | Đọc lại file mỗi lần gọi, sửa JSON rồi tải lại trang là thấy |
| Kiểm tra dị ứng | `shared/eform/di-ung.ts` | `DonThuocTab`, `GoiYTheoChanDoan` | Mọi chỗ thêm thuốc nên gọi `trungDiUng` |
| Sửa chữ giọng nói | `shared/giong-noi/sua-chu.ts` + `config/sua-chu-giong-noi.json` | `TroLyAi`, `scripts/eval-giong-noi.ts` | Màn mới có nút micro thì gọi `suaChu(cau, data.suaChu)` trên từng câu `onText` |
| Gợi ý theo thói quen | `shared/eform/thoi-quen.ts`, `/api/thoi-quen` | `GoiYTheoChanDoan`, `EformScreen` | `ghepGoiY` trả nhóm thói quen trước, bộ mẫu sau, dùng chung cho tab Chỉ định và Đơn thuốc |
| Gợi ý chữ mờ Tab | `shared/eform/goi-y-tab.ts`, `data/eform/thu-vien.json` | `TextBox`, `ThuVienButton` (`client/eform/fields.tsx`) | `khoCau` gom câu theo ô từ gõ tắt, thói quen, phiếu mẫu, thư viện; `timGoiYTab` chọn câu khớp phần đang gõ |
| Bộ gõ tắt riêng | `shared/eform/go-tat.ts`, `server/du-lieu/go-tat.ts` | `EformData.goTat`, gợi ý Tab | Đọc `data/go-tat/<tài khoản>.json` (gitignore), chưa có thì bộ giả; chưa gửi cho AI |
| Ô lệnh nhanh (gộp vào ô Trợ lý từ 30/11) | `client/eform/TroLyAi.tsx`, `shared/eform/{lenh-nhanh,nguon-mau,ap-lenh,phieu-mau}.ts` | `EformScreen` (trong bong bóng Trợ lý) | Một ô "Gõ mẫu, gõ tắt hoặc mô tả ca": Enter trên một dòng thì `xuLyLenh` tách tên mẫu, chi tiết, gõ tắt; không khớp (hoặc nhiều dòng, chữ từ micro) thì gửi Trợ lý AI. `goiYTenMau` gợi ý mẫu khi gõ. `apKetQuaLenh` trả các ô cần đổi, ô do mẫu điền (`oTuMau`), chỉ định chưa có, câu báo và số đếm `soO`/`soVang`; `EformScreen › apLenh` trả thêm `xem`, `hoanTac` cho dòng kết quả. Chạy trên máy, không gọi API; lúc Lưu `doiNguonKhiLuu` đổi ô do mẫu điền thành bác sĩ nhập |
| Bong bóng Trợ lý | `client/eform/BongBong.tsx` | `EformScreen` | Nút tròn góc dưới phải (hoặc F2) mở khung chứa `TroLyAi` (một ô + nút Điền, mục thu gọn Công cụ thử nghiệm và Tóm tắt buổi khám & ghi âm; nút Ghi âm nằm đầu mục sau, nội dung mục truyền vào qua prop `tomTatGhiAm`); `tuMo` tự mở lúc vào phiếu còn trống; khung luôn render, đóng thì `hidden` nên state và ghi âm không mất. Esc đóng và trả con trỏ về ô đang gõ; ghi âm tự dừng lúc đóng thì khung tự mở (không lấy con trỏ) |
| Đơn thuốc | `shared/eform/don-thuoc.ts` (`dieuKienIn`, `tongSoLuong`), `shared/clinical/approvals.ts` (phạm vi `prescription`), `client/eform/{DonThuocTab,BanIn}.tsx` | `EformScreen`, `server/clinical/approval-service.ts` (`/api/clinical/approve`), `/api/clinical/encounters` (lưu) | Đơn lưu trong khối `don_thuoc` của hồ sơ 1.3.0; AI không kê. `dieuKienIn` quyết định hai nút in |
| Demo luồng dữ liệu | `src/app/demo-luong`, `src/client/demo-luong/`, `src/server/demo-luong/`, `src/shared/clinical/pii/`, `src/shared/demo-luong/types.ts`, `/api/demo-luong/*` | trang `/demo-luong` | Bộ che PII là TS thuần ở `shared` (dùng được cả hai phía); điều phối 5 bước và kho phiếu ở `server`; client đọc stream NDJSON qua `client/demo-luong/api.ts` |

## Thêm mới thì đặt ở đâu

| Việc | Đặt ở |
|---|---|
| Trang mới | `src/app/<duong-dan>/page.tsx` (mỏng) + component ở `src/client/<ten-trang>/` |
| Component dùng ở từ hai trang trở lên | `src/client/chung/` |
| API mới | `src/app/api/<ten>/route.ts` (đọc request, kiểm tra bằng zod, gọi hàm server) + logic ở `src/server/` + kiểu ở `src/shared/api.ts` + hàm gọi ở `src/client/api.ts` |
| Tính năng gọi LLM hoặc model | `src/server/ai/` |
| Đọc/ghi file, biến môi trường | `src/server/du-lieu/` (hoặc `src/server/ai/` nếu là cấu hình AI) |
| Hàm tính toán thuần mà cả hai phía cần | `src/shared/` |
| Danh mục, ca mẫu | `config/`, `data/` (không đổi code) |
| Trường AI tách | `config/forms/*.json`; muốn hiện trên eForm thì thêm vào `shared/eform/dien-phieu.ts` và `client/eform/` |

## Sau này muốn tách thành hai app

Ranh giới đã đúng chỗ nên tách được mà không viết lại logic: chuyển `src/server` + `src/app/api` sang một server Node riêng (ví dụ Hono), `src/shared` thành gói dùng chung, còn lại là app giao diện. Việc phải làm thêm: CORS, đổi URL trong `client/api.ts` và `MicButton.tsx`, và trang `/` với `/ket-qua` phải lấy dữ liệu qua API thay vì đọc file lúc render. Chưa làm vì với prototype hiện tại chỉ thêm việc mà không thêm lợi ích.
