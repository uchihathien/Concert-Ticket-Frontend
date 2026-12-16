import { NextResponse } from 'next/server';
import { auth } from '@/auth';

/**
 * Chuyển tiếp yêu cầu dự báo sang dịch vụ dự báo (Python, research/forecast-data/du_bao_api.py).
 *
 * Dịch vụ đó không có đăng nhập và chỉ nghe ở mạng nội bộ (máy dev: 127.0.0.1; prod: `FORECAST_API_URL`
 * trỏ tới container `nexa-forecast`), nên trình duyệt không gọi thẳng được.
 * Route này chỉ cho người đã đăng nhập web-admin đi qua. Dự báo không đọc dữ liệu của tổ chức nào —
 * mọi thông tin đều do chính trang gửi lên — nên không cần kiểm quyền theo tổ chức ở đây.
 *
 * Dịch vụ tắt thì trả 503 với câu dễ hiểu; phần còn lại của trang không bị ảnh hưởng.
 */
export const dynamic = 'force-dynamic';

const FORECAST_API_URL = process.env.FORECAST_API_URL ?? 'http://127.0.0.1:8765';
const MAX_BODY_BYTES = 10_000;
const TIMEOUT_MS = 5_000;

export async function POST(request: Request) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ loi: 'Cần đăng nhập.' }, { status: 401 });
  }

  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return NextResponse.json({ loi: 'Dữ liệu gửi lên quá lớn.' }, { status: 413 });
  }

  try {
    const upstream = await fetch(`${FORECAST_API_URL}/api/du-bao`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    const data: unknown = await upstream.json().catch(() => ({ loi: 'Phản hồi không hợp lệ.' }));
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    return NextResponse.json(
      { loi: 'Dịch vụ dự báo tạm thời không phản hồi. Thử lại sau ít phút.' },
      { status: 503 },
    );
  }
}
