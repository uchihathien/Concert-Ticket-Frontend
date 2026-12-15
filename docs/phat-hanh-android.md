# Phát hành APK Android qua GitHub Releases

Workflow `.github/workflows/android-release.yml` build hai APK Release đã ký và tạo một GitHub Release
mỗi khi một tag `v*` được đẩy lên.

| Biến thể | File trên Release | Package |
|---|---|---|
| Khách mua vé | `NexaTicket-<version>.apk` | `com.nexaticket.customer` |
| Ban tổ chức, nhân viên soát vé | `NexaTicket-Staff-<version>.apk` | `com.nexaticket.staff` |

App là Expo managed (không có `android/` trong repo). Workflow chạy `expo prebuild` rồi
`./gradlew assembleRelease` trên runner, ký lại bằng `apksigner` với keystore phát hành. Không cần
tài khoản EAS và không cần deploy backend.

## 1. Tạo keystore (làm một lần)

Chạy trên máy cá nhân, **ngoài** thư mục repo:

```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore ~/nexaticket-release.keystore \
  -alias nexaticket \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=NexaTicket, O=NexaTicket, C=VN"
```

`keytool` hỏi mật khẩu. Với keystore PKCS12, mật khẩu khoá bằng mật khẩu keystore.

- Sao lưu file keystore và mật khẩu ở nơi an toàn (trình quản lý mật khẩu).
- **Mất keystore là mất quyền cập nhật app.** Người dùng phải gỡ app cũ mới cài được bản ký bằng khoá mới.
- Không commit keystore: `.gitignore` đã chặn `*.jks` và `*.keystore`.

## 2. Cấu hình GitHub

Vào **Settings → Secrets and variables → Actions** của repo.

### Secrets (tab *Secrets*)

| Tên | Giá trị |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Nội dung keystore mã hoá base64: `base64 -i ~/nexaticket-release.keystore \| pbcopy` (macOS) hoặc `base64 -w0 nexaticket-release.keystore` (Linux) |
| `ANDROID_KEYSTORE_PASSWORD` | Mật khẩu keystore |
| `ANDROID_KEY_ALIAS` | Alias của khoá, ví dụ `nexaticket` |
| `ANDROID_KEY_PASSWORD` | Mật khẩu khoá (PKCS12: bằng mật khẩu keystore) |

Có thể dùng GitHub CLI, giá trị đọc từ stdin nên không lộ trong lịch sử shell:

```bash
base64 -i ~/nexaticket-release.keystore | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEYSTORE_PASSWORD   # gh hỏi giá trị
gh secret set ANDROID_KEY_ALIAS --body nexaticket
gh secret set ANDROID_KEY_PASSWORD
```

### Variables (tab *Variables*)

Các biến `EXPO_PUBLIC_*` được nhúng vào app lúc build, ai giải nén APK cũng đọc được. Vì vậy chúng là
*Variables*, không phải *Secrets*: chỉ chứa địa chỉ công khai, không chứa khoá API.

| Tên | Bắt buộc | Ví dụ |
|---|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | Có | `https://api.nexaticket.vn` |
| `EXPO_PUBLIC_KEYCLOAK_ISSUER` | Có | `https://id.nexaticket.vn/realms/nexaticket` |
| `EXPO_PUBLIC_MEDIA_BASE_URL` | Khi ảnh không cùng gốc API | `https://media.nexaticket.vn` |
| `EXPO_PUBLIC_WEB_URL` | Khi web không ở cổng 3000 cùng máy API | `https://nexaticket.vn` |
| `EXPO_PUBLIC_REALTIME_URL` | Khi realtime không suy được từ API | `wss://api.nexaticket.vn/...` |
| `EXPO_PUBLIC_STAFF_LOGIN_DOMAIN` | Khi khác mặc định | |
| `EXPO_PUBLIC_SUPPORT_EMAIL`, `EXPO_PUBLIC_SUPPORT_HOTLINE` | Không | |

Workflow **dừng ngay** nếu một trong các trường hợp sau xảy ra:

- thiếu `EXPO_PUBLIC_API_BASE_URL` hoặc `EXPO_PUBLIC_KEYCLOAK_ISSUER`;
- một địa chỉ trỏ vào `localhost`, `127.x`, `10.0.2.2`, `0.0.0.0`;
- một địa chỉ không phải `https://` (hoặc `wss://`). APK Release trên Android 9 trở lên chặn kết nối
  `http://`, nên IP LAN kiểu `http://192.168.1.18:8080` chỉ dùng được với Expo Go hoặc bản debug.

Keycloak production phải khai redirect URI `nexaticket://auth` cho client `mobile-customer` và
`nexaticket-staff://auth` cho client `mobile-staff`.

## 3. Phát hành

```bash
git checkout main && git pull
git tag -a v1.0.0 -m "NexaTicket 1.0.0"
git push origin v1.0.0
```

- Tag phải có dạng `vMAJOR.MINOR.PATCH`, MINOR và PATCH ≤ 99. Có thể thêm hậu tố pre-release, ví dụ
  `v1.1.0-beta.1`; Release khi đó được đánh dấu *Pre-release*.
- `versionName` lấy từ tag (`1.0.0`). `versionCode` = MAJOR×10000 + MINOR×100 + PATCH, nên tag sau phải
  lớn hơn tag trước thì Android mới cho cài đè.
- Workflow build lại commit mà tag trỏ tới.

### Làm lại một tag lỗi

Nếu build hỏng, workflow không tạo Release. Sửa lỗi, xoá tag rồi gắn lại:

```bash
git push origin :refs/tags/v1.0.0 && git tag -d v1.0.0
git tag -a v1.0.0 -m "NexaTicket 1.0.0" && git push origin v1.0.0
```

## 4. Theo dõi và tải APK

1. Tab **Actions** → workflow **Android Release** → lần chạy có tên tag. Thứ tự các job:
   **Kiểm tra tag, secret và cấu hình** → **Build APK (customer / staff)** → **Tạo GitHub Release**.
   Lỗi cấu hình hiện thành dòng đỏ có tiêu đề ở trang tóm tắt của lần chạy.
2. Khi xong, vào tab **Releases** (`https://github.com/<owner>/<repo>/releases`). Release mang tên
   `NexaTicket v1.0.0`, gồm phần hướng dẫn cài, ghi chú phát hành tự sinh, hai APK và `SHA256SUMS.txt`.
3. Trên điện thoại Android: mở trang Release, bấm file `.apk` để tải, mở file. Nếu được hỏi, cho phép
   trình duyệt cài ứng dụng không rõ nguồn gốc.

Trước khi tải lên Release, mỗi APK được kiểm tra:

- chữ ký trùng vân tay SHA-256 của keystore phát hành, không phải khoá debug;
- đúng package, `versionName` và `versionCode`;
- không ở chế độ debuggable;
- bundle JS có chứa đúng `EXPO_PUBLIC_API_BASE_URL`.

Một biến thể hỏng thì không có Release nào được tạo.
