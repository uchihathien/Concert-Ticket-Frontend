import { createApiClient, listPublicEvents } from '@nexaticket/ts-sdk';

/**
 * Client gọi API từ **phía server**, dùng cho các trang công khai.
 *
 * Ba lý do không gọi những endpoint này từ trình duyệt:
 *
 * 1. Trang chủ, danh sách và chi tiết sự kiện cần HTML đầy đủ cho SEO — đây là những trang khách
 *    vào từ Google và từ link chia sẻ.
 * 2. Không vướng CORS. Gateway hiện chưa khai `Access-Control-*` nào, nên request từ trình duyệt
 *    sang cổng 8080 bị chặn ngay ở preflight.
 * 3. Catalog công khai không cần token, nên chẳng có gì phải đưa xuống client.
 *
 * `API_BASE_URL` tách khỏi `NEXT_PUBLIC_API_BASE_URL` vì hai bên đứng ở hai chỗ khác nhau: tiến
 * trình Next thường gọi được địa chỉ nội bộ mà trình duyệt không thấy.
 */
/** Mã đáng thử lại: gateway đang giới hạn tốc độ (429) hoặc dịch vụ phía sau tạm lỗi (502–504). */
const RETRYABLE = new Set([429, 502, 503, 504]);
const RETRY_DELAYS_MS = [250, 750];

/**
 * `fetch` có thử lại cho các lệnh GET phía server.
 *
 * Mọi request từ tiến trình Next tới gateway đi ra từ **cùng một địa chỉ IP**, nên chúng dùng chung
 * một hạn mức của khách vãng lai ở gateway (`RATE_LIMIT_RPS`/`RATE_LIMIT_BURST`). Khi trang kết
 * quả tìm kiếm prefetch hàng loạt trang sự kiện, hạn mức ấy cạn trong chốc lát và gateway trả 429 —
 * trước đây lỗi đó ném thẳng lên ranh giới lỗi và khách thấy "Có lỗi xảy ra" dù sự kiện vẫn ổn.
 *
 * Chỉ thử lại GET (đọc, không đổi trạng thái), tối đa hai lần, tôn trọng `Retry-After` nếu có
 * nhưng không chờ quá 2 giây để trang không treo.
 */
export const retryingFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? 'GET').toUpperCase();
  let response = await fetch(input, init);
  if (method !== 'GET') return response;
  for (const fallbackDelay of RETRY_DELAYS_MS) {
    if (!RETRYABLE.has(response.status)) return response;
    const retryAfter = Number(response.headers.get('Retry-After'));
    const delay =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 2000)
        : fallbackDelay;
    await new Promise((resolve) => setTimeout(resolve, delay));
    response = await fetch(input, init);
  }
  return response;
};

export const serverApi = createApiClient({
  fetch: retryingFetch,
  baseUrl:
    // `||` chứ KHÔNG `??`: build-arg rỗng là chuỗi rỗng, và `??` cho nó đi qua — xem
    // resolveApiBaseUrl. Ở đây KHÔNG dùng chế độ cùng gốc: tiến trình Node không có "gốc" nào để
    // nối đường tương đối vào, nên phải là URL tuyệt đối. prod.yml cấp API_BASE_URL=http://api-gateway:8080.
    process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080',
});

/**
 * Danh sách thành phố cho bộ lọc ở header.
 *
 * `GET /v1/events` trả kèm `cities` nên xin đúng một bản ghi là đủ — không có endpoint riêng cho
 * việc này.
 *
 * Nuốt lỗi và trả mảng rỗng là có chủ đích: header nằm trong layout của *mọi* trang công khai,
 * nên để lỗi mạng nổi lên đây đồng nghĩa với việc catalog chết thì cả trang điều khoản, trang hỗ
 * trợ cũng trắng theo. Không có thành phố thì bộ chọn tự ẩn, phần còn lại của site vẫn chạy.
 */
export async function loadCities(): Promise<string[]> {
  try {
    const page = await listPublicEvents(serverApi, { size: 1 });
    return page.cities;
  } catch {
    return [];
  }
}
