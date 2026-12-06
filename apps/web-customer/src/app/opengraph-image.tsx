import { ImageResponse } from 'next/og';

/**
 * Ảnh chia sẻ mặc định (og:image) 1200×630 cho mọi trang không có ảnh riêng.
 *
 * Chỉ dùng chữ Latin không dấu: font mặc định của `next/og` không có đủ dấu tiếng Việt, và tải
 * font từ mạng lúc dựng ảnh là thêm một điểm hỏng không cần thiết.
 */
export const alt = 'NexaTicket';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '80px',
        background: 'linear-gradient(135deg, #0b0b0f 0%, #2a1458 55%, #d9437a 100%)',
        color: '#ffffff',
      }}
    >
      <div style={{ fontSize: 120, fontWeight: 700, letterSpacing: '-4px' }}>NexaTicket</div>
      <div style={{ fontSize: 40, opacity: 0.8, marginTop: 24 }}>
        Concerts · Theatre · Sports · Talks
      </div>
    </div>,
    size,
  );
}
