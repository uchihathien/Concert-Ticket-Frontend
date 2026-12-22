import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupportChat } from '../SupportChat';
import { renderWithApi, type FakeCall } from './harness';

// Đổi được giữa các test: "chưa đăng nhập" là một trường hợp nghiệm thu của trợ lý đặt vé.
const auth = vi.hoisted(() => ({ state: 'authenticated' as 'authenticated' | 'unauthenticated' }));

vi.mock('@nexaticket/auth/client', () => ({
  useSessionState: () => ({ state: auth.state }),
}));

// Mỗi test mở đầu bằng khách đã đăng nhập; chỉ test "chưa đăng nhập" đổi nó.
beforeEach(() => {
  auth.state = 'authenticated';
});

const chips = {
  kind: 'CHOICES',
  step: 'ZONE',
  prompt: 'Bạn chọn hạng vé nào?',
  options: [
    { label: 'VIP', value: 'Hạng VIP', hint: '1.800.000đ · còn 12 chỗ' },
    { label: 'Phổ thông', value: 'Hạng Phổ thông', hint: '450.000đ' },
  ],
};

const proposal = {
  kind: 'BOOKING_PROPOSAL',
  id: 'p1',
  summary: '2 vé VIP · Đêm nhạc Trịnh · 20:00 ngày 20/11/2026',
  eventTitle: 'Đêm nhạc Trịnh',
  sessionStartsAt: '2026-11-20T13:00:00Z',
  zoneCode: 'A',
  quantity: 2,
  totalVnd: 3_600_000,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
};

/**
 * Lượt thứ n của POST /support trả `replies[n]`. Hội thoại (GET messages) trả lại thẻ của lượt gần nhất —
 * đúng như server, nơi thẻ đang mở được dựng lại từ đề xuất/bản nháp đã lưu.
 */
function mount(replies: unknown[]) {
  let n = 0;
  let current: unknown = null;
  return renderWithApi(<SupportChat />, (call: FakeCall) => {
    if (call.method === 'POST' && call.path === '/v1/chat/agent/support') {
      current = replies[Math.min(n, replies.length - 1)];
      n += 1;
      return {
        status: 200,
        body: { sessionId: 'cs1', answer: 'Mình hỏi tiếp nhé.', toolsUsed: [], action: current },
      };
    }
    if (call.method === 'GET' && call.path === '/v1/chat/agent/sessions/cs1/messages') {
      return {
        status: 200,
        body: { sessionId: 'cs1', handoff: null, messages: [], action: current },
      };
    }
    throw new Error(`Không có route giả cho ${call.method} ${call.path}`);
  });
}

function asked(calls: FakeCall[]) {
  return calls
    .filter((c) => c.method === 'POST' && c.path === '/v1/chat/agent/support')
    .map((c) => (c.body as { message: string }).message);
}

describe('SupportChat — đặt vé bằng chip', () => {
  beforeEach(() => {
    auth.state = 'authenticated';
    window.sessionStorage.clear();
    // jsdom không cài scrollTo cho phần tử; khung chat cuộn xuống tin mới nhất sau mỗi lượt.
    Element.prototype.scrollTo = vi.fn();
  });

  it('bấm chip gửi đúng value của chip, không sửa chữ', async () => {
    const { calls } = mount([chips, proposal]);

    fireEvent.change(screen.getByLabelText('Tin nhắn'), {
      target: { value: 'cho mình 2 vé đêm nhạc Trịnh' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    const vip = await screen.findByRole('button', { name: /VIP.*còn 12 chỗ/ });
    fireEvent.click(vip);

    await waitFor(() => expect(asked(calls)).toEqual(['cho mình 2 vé đêm nhạc Trịnh', 'Hạng VIP']));
    expect(await screen.findByText('Đề xuất đặt vé')).toBeInTheDocument();
  });

  it('thẻ đề xuất có nút Đổi lựa chọn gửi câu đổi lựa chọn', async () => {
    const { calls } = mount([proposal, chips]);

    fireEvent.change(screen.getByLabelText('Tin nhắn'), {
      target: { value: 'đặt 2 vé VIP đêm nhạc Trịnh' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Đổi lựa chọn' }));

    await waitFor(() => expect(asked(calls)).toContain('Đổi lựa chọn'));
    expect(await screen.findByText('Bạn chọn hạng vé nào?')).toBeInTheDocument();
  });
});

describe('SupportChat — đề xuất hết hạn', () => {
  beforeEach(() => {
    auth.state = 'authenticated';
    window.sessionStorage.clear();
    Element.prototype.scrollTo = vi.fn();
  });

  it('đề xuất quá hạn hiện nút Đặt lại, bấm là gửi câu dựng lại đơn cũ', async () => {
    const expired = { ...proposal, expiresAt: new Date(Date.now() - 1_000).toISOString() };
    const { calls } = mount([expired, proposal]);

    fireEvent.change(screen.getByLabelText('Tin nhắn'), { target: { value: 'đặt 2 vé VIP' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByText(/Đề xuất đã hết hạn/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại' }));

    await waitFor(() => expect(asked(calls)).toEqual(['đặt 2 vé VIP', 'Đặt lại như cũ']));
  });

  it('thẻ đề xuất còn hạn gợi ý cách sửa bằng lời', async () => {
    mount([proposal]);

    fireEvent.change(screen.getByLabelText('Tin nhắn'), { target: { value: 'đặt 2 vé VIP' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByText(/đổi thành 3 vé/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đặt lại' })).not.toBeInTheDocument();
  });
});

describe('SupportChat — chưa đăng nhập', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    Element.prototype.scrollTo = vi.fn();
    auth.state = 'unauthenticated';
  });

  it('mời đăng nhập thay vì cho gõ rồi báo lỗi; không gọi API nào', async () => {
    const { calls } = mount([proposal]);

    expect(await screen.findByRole('link', { name: 'Đăng nhập để bắt đầu' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Tin nhắn')).not.toBeInTheDocument();
    expect(asked(calls)).toEqual([]);
  });
});

describe('SupportChat — hiển thị lượt chat', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('câu vừa gửi hiện ngay trong lúc chờ trợ lý trả lời', async () => {
    renderWithApi(<SupportChat />, (call: FakeCall) => {
      if (call.method === 'POST' && call.path === '/v1/chat/agent/support') {
        return {
          status: 200,
          body: { sessionId: 'cs1', answer: 'ok', toolsUsed: [], action: null },
        };
      }
      return { status: 200, body: { sessionId: 'cs1', handoff: null, messages: [], action: null } };
    });

    fireEvent.change(screen.getByLabelText('Tin nhắn'), {
      target: { value: 'BIGBANG diễn ngày nào?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(screen.getByText('BIGBANG diễn ngày nào?')).toBeTruthy();
    expect((screen.getByLabelText('Tin nhắn') as HTMLTextAreaElement).value).toBe('');
  });

  it('Enter lúc bộ gõ tiếng Việt đang soạn từ cuối: gửi đủ câu và ô nhập trống hẳn', async () => {
    const { calls } = renderWithApi(<SupportChat />, (call: FakeCall) =>
      call.method === 'POST'
        ? { status: 200, body: { sessionId: 'cs1', answer: 'ok', toolsUsed: [], action: null } }
        : { status: 200, body: { sessionId: 'cs1', handoff: null, messages: [], action: null } },
    );
    const box = screen.getByLabelText('Tin nhắn') as HTMLTextAreaElement;

    fireEvent.compositionStart(box);
    fireEvent.change(box, { target: { value: 'tìm sự kiện âm nhac' } });
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true, keyCode: 229 });
    // Chưa gửi khi từ cuối còn đang soạn.
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);

    // Bộ gõ chốt từ cuối ("nhac" → "nhạc") rồi mới kết thúc soạn.
    fireEvent.change(box, { target: { value: 'tìm sự kiện âm nhạc' } });
    fireEvent.compositionEnd(box);

    await waitFor(() =>
      expect(
        calls
          .filter((c) => c.method === 'POST')
          .map((c) => (c.body as { message: string }).message),
      ).toEqual(['tìm sự kiện âm nhạc']),
    );
    expect(box.value).toBe('');
  });

  it('gửi câu hỏi thì khung chat cuộn xuống ngay, không đợi trợ lý trả lời', async () => {
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    renderWithApi(<SupportChat />, (call: FakeCall) =>
      call.method === 'POST'
        ? // Trợ lý không trả lời được: số tin trong lịch sử không đổi, chỉ có bong bóng câu hỏi
          // vừa gửi hiện ra — đúng chỗ code cũ bỏ sót, nó chỉ cuộn khi lịch sử đổi.
          { status: 503, body: { code: 'UNAVAILABLE', message: 'tạm lỗi' } }
        : { status: 200, body: { sessionId: 'cs1', handoff: null, messages: [], action: null } },
    );
    await waitFor(() => expect(scrollTo).toHaveBeenCalled());
    scrollTo.mockClear();

    fireEvent.change(screen.getByLabelText('Tin nhắn'), { target: { value: 'còn vé không?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    await waitFor(() => expect(scrollTo).toHaveBeenCalled());
  });

  it('chữ đậm markdown hiện thành chữ đậm, không còn dấu sao', async () => {
    window.sessionStorage.setItem('nexaticket.support.session', 'cs1');
    renderWithApi(<SupportChat />, () => ({
      status: 200,
      body: {
        sessionId: 'cs1',
        handoff: null,
        action: null,
        messages: [
          {
            role: 'ASSISTANT',
            content: '**Đêm nhạc Trịnh** — vé từ 380.000đ',
            at: '2026-12-13T02:00:00Z',
          },
        ],
      },
    }));

    const strong = await screen.findByText('Đêm nhạc Trịnh');
    expect(strong.tagName).toBe('STRONG');
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });
});
