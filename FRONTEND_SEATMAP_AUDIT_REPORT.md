# Báo cáo audit & refactor sơ đồ chỗ 2D/3D — Website khách hàng NexaTicket

- Ngày: 2026-12-16
- Nhánh: `fix/so-do-2d-3d` (tách từ `origin/main` `388349b`, đã gồm PR #22). **Chưa commit, chưa push, chưa deploy.**
- Phạm vi: chỉ `apps/web-customer`. Không sửa Backend, Database, Redis, WebSocket, API contract, Mobile App, luồng giữ chỗ/thanh toán.
- Quy ước kết quả: **PASS** = đã kiểm thử thật và đạt; **FAIL** = đã kiểm và không đạt; **BLOCKED** = không kiểm được, có ghi lý do; **NOT TESTED** = chưa kiểm.

---

## 1. Tổng quan vấn đề

Trang sự kiện có khối "Sơ đồ chỗ và giá vé" với ba kiểu hiển thị: ảnh sơ đồ tĩnh do ban tổ chức tải lên, sơ đồ SVG 2D vẽ từ `floor-plan`, và mô hình 3D (three.js) dựng từ cùng dữ liệu đó. Khảo sát 145 sự kiện công khai trên production:

| Loại dữ liệu | Số sự kiện |
|---|---|
| Toàn khu đứng (GRID do backend tự xếp) | ~118 |
| Có ghế, bố cục ARC do người nhập đặt toạ độ (1–6 khu) | 33 |
| Có ảnh sơ đồ, các khu do backend tự xếp chồng (21/32/34 khu) | 3 |

Các lỗi chính đều nằm ở **component dùng chung**, không phải ở từng sự kiện:

1. Ảnh dọc bị thu nhỏ và để trống hai bên.
2. Danh sách hạng vé dài (21–34 khu) kéo trang dài 1.800–2.500px.
3. Mô hình 3D được dựng từ toạ độ do backend **tự xếp chồng** (không phải toạ độ thật), nên ra một dải dài, méo.
4. Camera 3D không vừa khung trên điện thoại.
5. 3D không có nhãn khu.
6. Thanh công cụ đè lên ảnh và lên chú thích.
7. Lựa chọn khu không đồng bộ giữa ảnh, 2D, 3D và bảng giá.

## 2. Danh sách lỗi, mức độ, root cause

| # | Lỗi | Mức độ | Root cause | Trạng thái |
|---|---|---|---|---|
| L1 | Mô hình 3D của BẢN TÂM / KOSMIK / Circus là một dải dài, không giống sơ đồ thật | Cao | Backend tự xếp các khu có layout `null` thành cột GRID dọc (`FloorPlan.of`). Frontend coi đó là toạ độ thật để dựng 3D và 2D. API công khai không có cờ "auto". | Đã sửa: `seat-map-views.ts` mô phỏng lại con trỏ xếp chồng của backend để nhận ra plan tự xếp và **không** dựng 2D/3D giả cho loại này |
| L2 | Ảnh sơ đồ dọc nhỏ, thừa khoảng trắng hai bên | Cao | Khung ảnh cố định tỉ lệ ngang, `max-height` cứng | Đã sửa: khung theo tỉ lệ thật của ảnh (`--map-ratio`), bố cục riêng cho ảnh dọc (11fr/9fr) |
| L3 | Bảng giá 21–34 dòng kéo trang dài | Cao | Danh sách không giới hạn chiều cao, không có tìm kiếm | Đã sửa: cuộn trong khung ở ≥901px (cao bằng khung sơ đồ), thu gọn còn 8 dòng trên mobile, ô tìm kiếm khi ≥12 khu |
| L4 | 3D trên 375px bị cắt hai bên; khoảng đen thừa trên desktop | Cao | Khoảng cách camera cố định, không tính theo tỉ lệ khung | Đã sửa: `camera-fit.ts` chiếu 8 góc hộp bao (khu + sân khấu) qua camera thật, tìm khoảng cách nhỏ nhất vừa khung |
| L5 | Chú thích 3D đè nút "Đặt lại góc nhìn" trên mobile | Trung bình | Badge, hint và controls cùng vị trí tuyệt đối, không giới hạn bề rộng | Đã sửa: giới hạn `max-width`, mobile đưa badge xuống dưới, controls tự xuống dòng |
| L6 | 3D không có nhãn khu | Trung bình | Chưa có | Đã thêm nhãn sprite đặt tham lam bên trong đa giác khu, bỏ nhãn nếu không còn chỗ trống hoặc nhỏ hơn 10px trên màn hình |
| L7 | Thanh công cụ zoom đè lên ảnh | Trung bình | Toolbar đặt tuyệt đối trong khung ảnh | Đã sửa: chuyển xuống thanh riêng dưới ảnh |
| L8 | Chọn khu ở ảnh / 2D / 3D không đồng bộ bảng giá và nút đặt vé | Trung bình | Mỗi chế độ giữ state riêng | Đã sửa: một state `selected` dùng chung; CTA "Chọn vé {khu}" hoạt động ở mọi chế độ |
| L9 | Sự kiện chỉ có khu đứng vẫn hiện tab 2D/3D trống nghĩa | Thấp | Chọn tab không dựa trên dữ liệu | Đã sửa: tab sinh từ dữ liệu; không có hình thì hiện ghi chú "Sự kiện chưa có sơ đồ…" |
| L10 | Ảnh lỗi tải không có thông báo; iOS Safari không có fullscreen | Thấp | Thiếu trạng thái lỗi và đường dự phòng | Đã sửa: overlay lỗi + nút "Thử lại"; lightbox thay fullscreen khi trình duyệt không hỗ trợ |
| L11 | Tìm "hop tam d" không ra kết quả | Thấp | Tên khu có dấu " - " | Đã sửa: bỏ dấu, đổi dấu câu thành khoảng trắng, khớp theo từng từ |
| L12 | Mô hình 3D minh hoạ có thể bị hiểu là bản vẽ thật | Trung bình (AC-10) | Thiếu ghi chú | Đã sửa: ghi chú "Mô hình minh hoạ dựng từ toạ độ các khu… không phải bản vẽ thật"; chế độ ngồi thử ghi rõ "từ một vị trí đại diện của khu, không phải từ từng ghế" |

## 3. Kiến trúc chế độ hiển thị (giải pháp)

Hàm `resolveSeatMapViews({ seatMapImageUrl, floorPlan, handBuilt })` quyết định chế độ **chỉ dựa trên dữ liệu**, không theo từng sự kiện:

| Dữ liệu | Chế độ hiển thị |
|---|---|
| Có ảnh | `image` (Sơ đồ tĩnh) |
| Có mô hình dựng tay (venue model) | `2d` + `3d` |
| Plan có ghế, toạ độ do người nhập đặt (`placed`) | `2d` + `3d` |
| Plan có ghế, một phần tự xếp (`partial`) | chỉ `2d` |
| Plan tự xếp hoàn toàn (`auto`) hoặc chỉ có khu đứng | không có 2D/3D; nếu không có ảnh thì hiện ghi chú FALLBACK |

Tab đầu tiên có sẵn là mặc định. Trang đặt vé (`Venue3DPanel`) dùng cùng hàm này nên không còn hiện 3D sai ở đó.

## 4. File đã chỉnh sửa

Tất cả nằm trong `apps/web-customer/src/components/` (9 file sửa, 5 mục mới; tổng diff +1376/−412).

| File | Thay đổi |
|---|---|
| `seat-map-views.ts` | **Mới.** Nhận diện plan tự xếp, chọn chế độ hiển thị, nhãn tab |
| `EventSeatMapPreview.tsx` | Viết lại: tab theo dữ liệu, state chọn khu dùng chung, `ZonePrices` (tìm kiếm, thu gọn, hàng là `button` có `aria-pressed`), FALLBACK |
| `seat-map-preview.module.css` | Viết lại: bố cục 65:35, ảnh dọc, bảng giá cuộn trong khung, 1 cột ≤900px |
| `ZoomableMapImage.tsx` | Viết lại: zoom/pan/pinch/chạm đúp, phím `+ − 0 Esc`, trạng thái tải/lỗi/thử lại, fullscreen hoặc lightbox, toolbar dưới ảnh |
| `zoomable-map-image.module.css` | Viết lại theo tỉ lệ ảnh thật |
| `venue-3d/camera-fit.ts` | **Mới.** Tính khoảng cách camera vừa khung |
| `venue-3d/Venue3DScene.tsx` | Camera rig mới (fit, giữ zoom khi resize, lệnh in/out/fit, pinch), fog theo khoảng cách, ánh sáng, nhãn khu |
| `venue-3d/Venue3DViewer.tsx` | Viết lại: error boundary WebGL, thanh điều khiển có `aria-label`, fullscreen/lightbox, gợi ý riêng cho chuột và cảm ứng |
| `venue-3d/venue-3d.module.css` | Chống chồng badge/hint/controls, bố cục mobile |
| `venue-3d/Venue3DPanel.tsx` | Dùng `resolveSeatMapViews`, thêm ghi chú minh hoạ |
| `__tests__/fixtures/floor-plan-*.json` | **Mới.** 3 floor plan thật lấy từ production (đã ẩn venueId, bỏ danh sách ghế) |
| `__tests__/seat-map-views.test.ts` | **Mới.** 12 test |
| `__tests__/EventSeatMapPreview.test.tsx` | Sửa và bổ sung, tổng 20 test |
| `venue-3d/__tests__/camera-fit.test.ts` | **Mới.** 2 test |

Component tái sử dụng: `SeatMap` 2D (`packages/ui`, không sửa), `venueFromFloorPlan`, `pointInPolygon`, `polygonCentroid`, `standSurface`, hook `fullscreen` sẵn có.

## 5. Sự kiện đã kiểm thử (dữ liệu production, chỉ đọc)

| Sự kiện | Loại | Chế độ mong đợi |
|---|---|---|
| `ban-tam-quang-hung-masterd-fancon` | Ảnh dọc, 34 khu | Chỉ ảnh tĩnh |
| `kosmik-live-concert-2026-hanoi-homecoming` | Ảnh ngang, 21 khu | Chỉ ảnh tĩnh |
| `ha-anh-tuan-circus-of-friends` | Ảnh, 32 khu | Chỉ ảnh tĩnh |
| `noel-cho-tinh-nhan-anniversary-liveshow` | ARC nhiều khu | 2D + 3D |
| `ben-thanh-dem-nhac-quoc-thien` | ARC | 2D + 3D |
| `ben-thanh-dem-nhac-hoang-ton` | ARC | 2D (đo chồng chữ) |
| `san-khau-hong-van-bat-ca-ba-tay` | ARC 1 khu | 2D + 3D |
| `kich-thieu-nhi-vi-nu-cuoi-tre-tho` | ARC 3 khu | 2D + 3D |
| `raverse` | 3 khu đứng | FALLBACK |
| `la-nha-garden-workshop-kokedama` | 30 khu đứng | FALLBACK |

Không có sự kiện nào trên production có sân khấu ở giữa, nhiều tầng, hoặc mô hình 3D dựng tay (BigBang Mỹ Đình không có trên prod). Các trường hợp này chỉ được kiểm bằng unit test có sẵn.

## 6. Ảnh Before/After

Tất cả nằm trên máy dev, không đưa vào repo:

| Thư mục | Nội dung |
|---|---|
| `~/nexaticket-logs/seatmap2/before/` | Production hiện tại (18 ảnh) |
| `~/nexaticket-logs/seatmap2/before-local/` | `main` chạy cục bộ trước khi sửa (8 ảnh) |
| `~/nexaticket-logs/seatmap2/after/` | Sau khi sửa (21 ảnh, có fullscreen, góc ngồi thử, reset) |
| `~/nexaticket-logs/seatmap2/matrix/` | Ma trận 9 sự kiện × 7 bề rộng, có 3D (91 ảnh) và `matrix.log` |

Số đo tiêu biểu:

| Trường hợp | Trước | Sau |
|---|---|---|
| BẢN TÂM 1440, khung ảnh | 898×460 (ảnh dọc nằm giữa khoảng trắng) | 588×736, đúng tỉ lệ 0,799 so với ảnh 0,800 |
| BẢN TÂM 1440, chiều cao bảng giá | 2.495px | 691px, cuộn bên trong (≤ khung 738px) |
| BẢN TÂM 375, bảng giá | 1.862px | 8 dòng + nút "Xem tất cả 34 khu" |
| BẢN TÂM 3D | Dải hẹp dài, sai hình | Không còn tab 3D (plan tự xếp) |
| Noel 3D 375 | Mô hình bị cắt hai bên, gợi ý đè nút | Vừa khung, không chồng |

## 7. Kết quả theo tiêu chí nghiệm thu

| AC | Nội dung | Kết quả | Bằng chứng / ghi chú |
|---|---|---|---|
| AC-01 | Ảnh đầy đủ, không biến dạng | **PASS** | Tỉ lệ khung 0,799 so với ảnh 0,800; ảnh `contain`, không crop ở mức zoom mặc định |
| AC-02 | Không còn khoảng trống bất hợp lý | **PASS** | Ảnh dọc và ảnh ngang ở 7 bề rộng; 3D fit theo khu + sân khấu thay vì cả "bowl" |
| AC-03 | Không chồng chữ trên 2D | **PASS** | Đo bounding box mọi `<text>` trong SVG trên bản build production: 5 sự kiện × (375, 1440), 0 cặp chồng, 0 nhãn tràn khung |
| AC-04 | Nhãn đúng khu | **PASS** | 2D: nhãn do `SeatMap` đặt theo khu. 3D: nhãn chỉ được đặt tại điểm nằm trong đa giác của chính khu đó; kiểm bằng ảnh Noel và san-khau |
| AC-05 | Highlight đúng khu được chọn | **PASS** | Bấm KHU-C trong SVG → đúng 1 dòng bảng giá sáng, CTA `zone=KHU-C`; bấm trên mô hình 3D → đúng 1 dòng sáng |
| AC-06 | 3D không kéo dài, méo | **PASS** | Plan tự xếp không còn dựng 3D; plan `placed` hiển thị đúng tỉ lệ ở 7 bề rộng |
| AC-07 | Camera thấy toàn bộ mô hình khi mở | **PASS** | Unit test: mọi điểm khu + sân khấu nằm trong 0,92 NDC và chiếm >50% khung với tỉ lệ 0,66/1/1,56/2,4; ảnh ma trận |
| AC-08 | Reset và Fit to View đúng | **PASS** | Kiểm tương tác: `+` đổi khung, "Vừa khung" và "Đặt lại" đưa về khung ban đầu (ảnh `i-noel-1440-3d-reset.png`) |
| AC-09 | 3D phản ánh đúng cấu trúc dữ liệu hỗ trợ | **PASS** (trong phạm vi dữ liệu) | Chỉ dựng 3D khi toạ độ khu do người nhập đặt. Sân khấu giữa và nhiều tầng: **NOT TESTED** trên dữ liệu thật vì prod không có |
| AC-10 | Không trình bày mô hình giả định như thật | **PASS** | Ghi chú minh hoạ hiện ở trang sự kiện và trang đặt vé (unit test + ảnh) |
| AC-11 | Ngồi thử đúng phạm vi | **PASS** | Badge "Đang xem từ: Khu C · 2.000.000 ₫"; ghi rõ là vị trí đại diện của khu; nút "Toàn cảnh" bỏ chọn |
| AC-12 | Danh sách dài gọn gàng | **PASS** | Tìm "hop tam d" ra 4 khu; thu gọn còn 8, mở đủ 34; desktop cuộn trong khung |
| AC-13 | Sơ đồ và bảng giá đồng bộ | **PASS** | Chọn giữ nguyên khi đổi 2D↔3D (unit test + trình duyệt); ở chế độ ảnh, chọn trong bảng giá điều khiển CTA |
| AC-14 | Zoom, Pan, Reset, Fullscreen | **PASS** (chuột/bàn phím) | Zoom 140%, kéo, đặt lại, phím `+`, bấm đúp 200%, fullscreen ảnh và 3D. **Pinch và chạm đúp trên thiết bị thật: BLOCKED** (chỉ giả lập touch trong Chrome) |
| AC-15 | Responsive | **PASS** (giả lập) | 9 sự kiện × 375/390/430/768/1024/1440/1920: tràn ngang = 0 ở mọi ô. Thiết bị thật iOS/Android: **NOT TESTED** |
| AC-16 | Không lỗi Console/Runtime/Hydration/WebGL | **PASS** | Console sạch ở ma trận, ở 39 kiểm tra tương tác và ở bản build production. WebGL dùng SwiftShader; lỗi WebGL được `SceneBoundary` bắt và hiện thông báo |
| AC-17 | Không regression luồng đặt vé | **BLOCKED** một phần | Trang `/booking/*` bị middleware chuyển về `/login`, và mọi đặt chỗ trên prod là tiền thật (payOS thật) → không kiểm trên trình duyệt. Đã kiểm: unit test `SeatPicker`, `Venue3DPanel`, thanh toán, đơn hàng đều pass (126/126); không sửa file nào của luồng giữ chỗ/thanh toán; link CTA giữ đúng dạng `/booking/{sid}?event=…&zone=…` |
| AC-18 | Lint | **PASS** | `eslint .` (web-customer) không lỗi |
| AC-19 | TypeScript | **PASS** | `tsc --noEmit` sạch |
| AC-20 | Production build | **PASS** | `next build` exit 0; `/events/[slug]` 8,65 kB (First Load 186 kB), `/booking/[sessionId]` 7,08 kB; 3D vẫn lazy-load (`next/dynamic`, `ssr:false`) |
| AC-21 | Áp dụng cho sự kiện mới không cần sửa code | **PASS** | Không có slug hay toạ độ cứng nào; chế độ suy ra từ dữ liệu. Kiểm trên 10 sự kiện khác loại |
| AC-22 | Không ảnh hưởng Backend, DB, Mobile | **PASS** | `git diff` chỉ chạm `apps/web-customer/src/components/`; `packages/ui` không đổi (197/197 test pass) |

## 8. Kết quả kiểm thử chi tiết

**Unit test**

| Gói | Kết quả |
|---|---|
| `apps/web-customer` | 126/126 pass (17 file) |
| `packages/ui` | 197/197 pass |

**Kiểm tra tương tác** (`interact2.mjs`, Chrome thật, dữ liệu prod chỉ GET): **39/39 PASS**

- Ảnh BẢN TÂM ở 1440:
  - không có tab 3D;
  - zoom, kéo, reset, phím, bấm đúp, fullscreen;
  - tìm kiếm;
  - CTA `zone=HOP-D2`;
  - bảng giá cuộn trong khung.
- BẢN TÂM ở 375: thu gọn 8 → mở 34, không tràn ngang.
- Noel ở 1440 và 390:
  - 2D là tab mặc định;
  - chọn trên SVG thì bảng giá và CTA đổi theo;
  - 3D giữ lựa chọn;
  - "Toàn cảnh" bỏ chọn;
  - zoom;
  - bấm trên mô hình thì sáng đúng 1 dòng;
  - fullscreen canvas.

**Ma trận responsive** (`shot2.mjs`): 63 ô (9 sự kiện × 7 bề rộng), cả tab 3D. Tràn ngang = 0, không lỗi console.

**Đo chồng chữ 2D** (`overlap.mjs`, bản build production): 0 chồng ở 5 sự kiện ARC × 2 bề rộng.

**Chưa kiểm**

| Hạng mục | Trạng thái | Lý do |
|---|---|---|
| Luồng đặt vé trên trình duyệt | BLOCKED | Cần đăng nhập; prod dùng payOS thật |
| Thiết bị cảm ứng thật | BLOCKED | Không có thiết bị trong phiên này |
| Trình đọc màn hình | NOT TESTED | Đã có `aria-label`, `aria-pressed`, `role` cho toolbar và group nhưng chưa chạy VoiceOver/NVDA |
| Sân khấu giữa, nhiều tầng, mô hình dựng tay | NOT TESTED trên dữ liệu thật | Prod không có; chỉ có unit test sẵn có |
| Hiệu năng đo bằng Lighthouse/Profiler | NOT TESTED | Chỉ đo kích thước bundle; nhãn 3D dùng texture canvas, đám đông dùng InstancedMesh như cũ |

## 9. Dữ liệu còn thiếu và đề xuất cho Backend (chưa sửa)

1. **API công khai không có cờ "auto-placed".** Frontend đang phải mô phỏng lại thuật toán xếp chồng của backend (`AUTO_ZONE_GAP` 2.5, `OUTLINE_MARGIN` 0.7). Nếu backend đổi hằng số này, cách nhận diện sẽ sai.
   - Đề xuất: thêm `zone.layoutSource: "MANUAL" | "AUTO"` vào `/v1/events/{slug}/floor-plan`. Đây là thay đổi cộng thêm, không phá contract.
2. **Không có trường nhóm khu hoặc loại hạng vé** (VIP, SVIP, Hộp, Đứng…). Vì vậy bảng giá chưa nhóm được, chỉ có tìm kiếm và thu gọn.
   - Đề xuất: thêm `zone.group` hoặc `zone.category`.
3. **Toạ độ ARC của các sự kiện import là do script import tự đặt**, không phải mặt bằng thật. 3 sự kiện có ảnh thì hoàn toàn tự xếp.
   - Nếu muốn 2D/3D sát thực tế, cần nhập toạ độ thật trong trang quản trị.
4. **Sức chứa của BẢN TÂM / KOSMIK / Circus là ước lượng** (10×20 ghế thường, 4×10 lounge, 300 mỗi khu đứng).
5. **Script import cũ giới hạn 6 hạng vé** (`MAX_ZONES`), nên các sự kiện import khác có thể thiếu hạng. Việc này nằm ngoài phạm vi frontend.

Không có vấn đề nào **bắt buộc** phải sửa Backend để giao diện hiện tại hoạt động đúng. Các đề xuất trên giúp bỏ phần suy luận phía frontend và hiển thị đầy đủ hơn.

## 10. Lỗi chưa xử lý

- Production web vẫn chạy bản cũ (trước PR #22). Mọi cải tiến chỉ có hiệu lực sau khi deploy lại.
- Bảng giá chưa nhóm theo loại hạng (thiếu dữ liệu, xem mục 9).
- Với ảnh tĩnh, bấm lên ảnh không chọn được khu, vì ảnh không có vùng khu. Người dùng chọn khu qua bảng giá.

## 11. Hướng dẫn deploy lại Website Frontend

Repo `uchihathien/Concert-Ticket-Frontend`, compose `deploy/compose/dokploy.yml`, service `web-customer`.

1. Review diff nhánh `fix/so-do-2d-3d`, commit, push và mở PR vào `main`. Chỉ làm khi đã được duyệt.
2. CI (`.github/workflows/ci.yml`) phải xanh: lint, typecheck, test, build.
3. Merge PR, rồi trong Dokploy chọn app frontend, bấm **Deploy** (hoặc dựa vào Autodeploy nếu đã bật cho `main`).
   - `NEXT_PUBLIC_*` được nhúng lúc build qua `build.args`, nên phải **build lại image**; chỉ restart là không đủ.
4. Sau deploy, kiểm tra:
   - `https://nexa.dainn.online/events/ban-tam-quang-hung-masterd-fancon`: ảnh dọc to, bảng giá cuộn trong khung, không có tab 3D;
   - `/events/noel-cho-tinh-nhan-anniversary-liveshow`: tab 2D + 3D, mô hình vừa khung trên điện thoại.
5. Không cần đổi biến môi trường, không cần migrate DB. Backend không cần deploy lại.
