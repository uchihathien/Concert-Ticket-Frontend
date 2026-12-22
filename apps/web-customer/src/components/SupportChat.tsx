'use client';

import { useSessionState } from '@nexaticket/auth/client';
import {
  ApiError,
  newIdempotencyKey,
  useAskSupport,
  useCancelProposal,
  useChatThread,
  useConfirmProposal,
  useRequestHumanAgent,
  type ActionCard,
  type BookingProposalCard,
  type ChatMessage,
  type ChoicesCard as ChoicesCardData,
  type PaymentCard as PaymentCardData,
} from '@nexaticket/ts-sdk';
import { Button, cx, formatTime, formatVnd, useToast } from '@nexaticket/ui';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { withEventMention, type AskSupportContext } from '@/lib/ask-support';
import { PaymentCard } from './PaymentCard';
import styles from './support-chat.module.css';

/**
 * Khung chat hỗ trợ: trợ lý trả lời trước, người thật tiếp quản khi cần.
 *
 * <h3>Ba trạng thái, ba giao diện khác nhau</h3>
 *
 * <ol>
 *   <li><b>Chưa đăng nhập.</b> Backend lấy danh tính từ JWT và không bao giờ từ body, nên không có
 *       chế độ khách vãng lai. Hiện lối đăng nhập thay vì một ô nhập sẽ báo lỗi sau khi gõ xong.
 *   <li><b>Trợ lý đang trả lời.</b> Gửi là có câu trả lời ngay trong phản hồi; không hỏi lại
 *       server làm gì.
 *   <li><b>Đã chuyển cho người thật.</b> Trợ lý ngừng hẳn (xem `HandoffUseCase` ở backend), nên ô
 *       nhập phải nói rõ là đang chờ người — hứa trả lời tức thì ở trạng thái này là hứa sai.
 *       Đây cũng là trạng thái duy nhất hội thoại được hỏi lại theo chu kỳ.
 * </ol>
 *
 * <h3>Thẻ hành động đi riêng với chữ</h3>
 *
 * Khi trợ lý lập đề xuất đặt vé, backend trả `action` có cấu trúc bên cạnh `answer`. Thẻ vẽ từ
 * `action`, KHÔNG BAO GIỜ parse câu của mô hình — chữ trên thẻ là dữ liệu hệ thống, và đơn chỉ ra
 * đời khi khách bấm Đồng ý (ADR-2001).
 *
 * Hai nguồn cho thẻ, theo thứ tự: `activeCard` (thẻ của lượt vừa gửi, có ngay cùng câu trả lời)
 * rồi `ChatThread.action` (thẻ còn mở của phiên, nguồn dựng lại sau khi tải lại trang). Mỗi lần hội
 * thoại được làm mới, `activeCard` nhường chỗ cho thẻ của hội thoại — hai nguồn cùng nói về một đề
 * xuất, và nguồn từ server mới biết nó còn mở hay đã hết hạn. Thẻ khách vừa huỷ/đóng được nhớ theo
 * khoá để bản cũ còn trong cache không hiện lại trong nhịp chờ làm mới.
 *
 * <h3>Phiên sống trong `sessionStorage`</h3>
 *
 * Đủ để khách chuyển trang mà không mất mạch hội thoại, và tự hết khi đóng tab — đúng vòng đời của
 * một cuộc hỏi đáp hỗ trợ. Dùng `localStorage` thì một máy dùng chung sẽ mở lại hội thoại của
 * người trước.
 */
export function SupportChat({
  eventContext = null,
  inPanel = false,
}: {
  eventContext?: AskSupportContext | null;
  /** Nằm trong khung nổi: lấp đầy khung, danh sách tin nhắn tự cuộn, ô nhập dính đáy. */
  inPanel?: boolean;
} = {}) {
  const { state } = useSessionState();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  /**
   * Bộ gõ tiếng Việt (Telex/VNI) giữ từ cuối ở trạng thái "đang soạn". Enter lúc đó mà gửi và xoá ô
   * ngay thì bộ gõ chốt từ ấy SAU khi ô đã trống — chữ cuối nằm lại trong ô dù tin đã đi. Nên Enter
   * giữa lúc soạn chỉ đánh dấu, đợi `compositionend` rồi mới gửi, với ô đã chứa đủ chữ.
   */
  const composing = useRef(false);
  const enterWhileComposing = useRef(false);
  const [sendQueued, setSendQueued] = useState(false);
  /** `send` của lượt render mới nhất — effect bên dưới phải đứng trước mọi `return` sớm. */
  const sendLatest = useRef<() => void>(() => {});
  // Gửi sau `compositionend`: chạy ở lượt render kế tiếp, khi `draft` đã có từ bộ gõ vừa chốt.
  useEffect(() => {
    if (!sendQueued) return;
    setSendQueued(false);
    sendLatest.current();
  }, [sendQueued]);
  /** Thẻ của lượt gần nhất; `null` nghĩa là lượt vừa rồi không có thẻ và thẻ cũ phải biến mất. */
  const [activeCard, setActiveCard] = useState<ActionCard | null>(null);
  /** Thẻ khách vừa huỷ hoặc đã xong; bản còn trong cache hội thoại không được hiện lại. */
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const toast = useToast();

  // Chỉ tải lịch sử khi đã đăng nhập: phiên cũ còn trong sessionStorage mà tải lúc chưa có token là
  // một 401, và 401 đánh dấu CẢ trang là "phiên hết hạn".
  const thread = useChatThread(state === 'authenticated' ? sessionId : null);
  const ask = useAskSupport();
  const requestHuman = useRequestHumanAgent();
  /**
   * Cuộn xuống tin mới nhất. Không có bước này thì câu trả lời vừa tới nằm ngoài tầm nhìn và khách
   * tưởng không có gì xảy ra.
   *
   * Theo dõi chính DOM của danh sách chứ không theo dõi state: tin mới đến từ nhiều nguồn (câu khách
   * vừa gửi hiện ngay, bong bóng "đang soạn", lịch sử nạp lại, thẻ đặt vé), và trước đây effect chỉ
   * bám vào số tin trong lịch sử — gửi câu mới thì hai bong bóng mới hiện ra mà khung không cuộn.
   * MutationObserver bắt mục mới; ResizeObserver bắt mục đổi chiều cao sau khi hiện (thẻ thanh
   * toán: khung xương → mã QR). Ref callback có hàm dọn (React 19) nên gắn/gỡ đúng lúc <ol> mount.
   */
  const listRef = useCallback((list: HTMLOListElement | null) => {
    if (!list) return;
    const toBottom = () => list.scrollTo({ top: list.scrollHeight });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(toBottom);
    const watchItems = () => {
      if (!resize) return;
      resize.disconnect();
      for (const item of list.children) resize.observe(item);
    };
    const added = new MutationObserver(() => {
      watchItems();
      toBottom();
    });
    added.observe(list, { childList: true });
    watchItems();
    toBottom();
    return () => {
      added.disconnect();
      resize?.disconnect();
    };
  }, []);
  const waited = useElapsedSeconds(ask.isPending);
  const threadCard = thread.data?.action ?? null;
  const shownCard =
    activeCard ?? (threadCard && cardKey(threadCard) !== dismissedKey ? threadCard : null);

  // Hội thoại vừa được làm mới: thẻ của lượt nhường chỗ cho thẻ của hội thoại (xem chú thích đầu file).
  const threadUpdatedAt = thread.dataUpdatedAt;
  useEffect(() => {
    setActiveCard(null);
  }, [threadUpdatedAt]);

  /**
   * Khoá chống trùng của câu đang gửi, giữ qua các lần thử lại.
   *
   * Kịch bản nó chặn: mạng rớt SAU khi server đã trả lời xong. Khách thấy lỗi, bấm gửi lại, và
   * cùng một câu hỏi được trả lời hai lần — hai lần tính tiền, hai cặp tin nhắn trùng trong hội
   * thoại. Giữ khoá theo NỘI DUNG câu hỏi chứ không theo lần bấm, nên chỉ lần gửi lại của đúng
   * câu ấy mới dùng lại khoá; sửa chữ rồi gửi là một ý định mới và nhận khoá mới.
   */
  const pendingKey = useRef<{ message: string; key: string } | null>(null);

  /**
   * Phiên đăng nhập hết hạn GIỮA cuộc chat (backend trả 401). Khung chat không tự biến thành cổng
   * đăng nhập — hội thoại vẫn hiện — mà thêm một thẻ mời đăng nhập lại, giữ nguyên câu khách vừa gõ.
   */
  const [needsLogin, setNeedsLogin] = useState(false);

  /**
   * Câu khách vừa gửi, hiện ngay trong lúc chờ trả lời.
   *
   * Tin nhắn trong hội thoại chỉ có sau khi server trả lời xong và hội thoại được tải lại — với mô hình
   * chạy tại chỗ là 30–60 giây. Trước đây suốt khoảng ấy ô nhập đã trống mà câu hỏi không hiện ở đâu cả,
   * khách tưởng tin nhắn bị mất và gõ lại. Bong bóng này biến mất khi hội thoại tải lại có câu thật.
   */
  const [optimistic, setOptimistic] = useState<{ text: string; at: string } | null>(null);
  useEffect(() => {
    if (!ask.isPending) setOptimistic(null);
    // Chỉ xoá khi hội thoại đã tải lại sau lượt gửi — xoá ngay lúc nhận phản hồi thì câu hỏi chớp tắt.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cố ý chỉ theo nhịp làm mới hội thoại
  }, [threadUpdatedAt]);

  /** Trang để quay về sau khi đăng nhập lại: chính trang đang mở khung chat (vd. trang sự kiện). */
  const [returnTo, setReturnTo] = useState('/support');
  useEffect(() => {
    setReturnTo(window.location.pathname + window.location.search);
  }, []);
  const loginHref = `/login?returnUrl=${encodeURIComponent(returnTo)}`;

  // Mở từ nút "Hỏi trợ lý về sự kiện này": điền sẵn tên sự kiện để khách chỉ việc gõ tiếp câu hỏi.
  useEffect(() => {
    if (eventContext && eventContext.source !== 'page')
      setDraft(`Về sự kiện "${eventContext.eventTitle}": `);
  }, [eventContext]);

  // Khôi phục phiên sau khi chuyển trang. Đọc trong effect chứ không lúc khởi tạo state:
  // sessionStorage không tồn tại lúc render ở server, và chạm vào nó ở đó làm hỏng hydrate.
  useEffect(() => {
    const saved = window.sessionStorage.getItem(SESSION_KEY);
    if (saved) setSessionId(saved);
  }, []);

  if (state !== 'authenticated') {
    return (
      <div className={styles.gate}>
        <p className={styles.gateText}>
          Đăng nhập để nhận hỗ trợ và tra cứu nhanh vé của bạn.
        </p>
        <Link className={styles.gateLink} href={loginHref}>
          Đăng nhập để bắt đầu
        </Link>
      </div>
    );
  }

  const messages = thread.data?.messages ?? [];
  const handoff = thread.data?.handoff ?? null;
  // Có phiếu = trợ lý đã ngừng trả lời, bất kể phiếu đang chờ hay đã có người nhận. Ô nhập phải
  // nói rõ là đang nhắn cho người, không cho trợ lý.
  const waitingForHuman = handoff !== null;
  // Dải "đang chờ" CHỈ đúng khi chưa ai nhận. Sau khi nhân viên bấm nhận, câu đó thành sai: khách
  // đang được hỗ trợ mà màn hình vẫn nói là đang chờ, và họ chờ tiếp thay vì nhắn.
  const stillQueued = handoff?.status === 'WAITING';

  /**
   * Gửi một câu. `text` có mặt khi câu đến từ một nút (chip, "Đổi lựa chọn", "Đặt lại") — khi đó ô nhập
   * giữ nguyên chữ khách đang gõ dở, và câu gửi đi là đúng `value` của nút, không sửa một ký tự (server
   * đối chiếu nó với danh sách chip vừa hiện).
   */
  async function send(text?: string) {
    const fromButton = text !== undefined;
    const typed = (text ?? draft).trim();
    // Câu khách tự gõ (không phải giá trị của nút) mà chưa nhắc sự kiện đang xem thì gắn tên vào.
    const message = fromButton ? typed : withEventMention(typed, eventContext);
    if (!typed || ask.isPending) return;

    const key =
      pendingKey.current?.message === message ? pendingKey.current.key : newIdempotencyKey();
    pendingKey.current = { message, key };

    if (!fromButton) setDraft('');
    setOptimistic({ text: message, at: new Date().toISOString() });
    try {
      const reply = await ask.mutateAsync({
        sessionId: sessionId ?? undefined,
        message,
        idempotencyKey: key,
      });
      pendingKey.current = null;
      // Lượt đầu tiên là lượt backend sinh ra id phiên. Ghi lại ngay, nếu không lượt thứ hai mở
      // một hội thoại mới và trợ lý mất hết ngữ cảnh vừa trao đổi.
      if (reply.sessionId !== sessionId) {
        setSessionId(reply.sessionId);
        window.sessionStorage.setItem(SESSION_KEY, reply.sessionId);
      }
      // Kể cả `null`: lượt không có thẻ thì thẻ cũ biến mất — một đề xuất của lượt trước không
      // còn là thứ khách đang nói tới.
      setActiveCard(reply.action);
      setNeedsLogin(false);
    } catch (error) {
      // Trả lại chữ đã gõ: bắt khách gõ lại một câu dài vì mạng chập là cách chắc chắn làm họ bỏ
      // cuộc giữa chừng. `pendingKey` cố ý KHÔNG xoá — lần gửi lại phải mang đúng khoá ấy.
      setOptimistic(null);
      if (!fromButton) setDraft(typed);
      if (error instanceof ApiError && error.status === 401) {
        setNeedsLogin(true);
        return;
      }
      toast.showError(error instanceof ApiError ? error : null);
    }
  }

  sendLatest.current = () => void send();

  return (
    <div className={cx(styles.chat, inPanel && styles.chatPanel)}>
      <ol className={styles.messages} ref={listRef}>
        {messages.length === 0 && !ask.isPending ? (
          <li className={styles.intro}>
            Hỏi mình bất cứ điều gì về vé, thanh toán hay quy định của sự kiện. Cần gặp người thật
            thì cứ nói — mình chuyển ngay.
          </li>
        ) : null}

        {messages.map((message, index) => (
          <li
            key={`${message.at}-${index}`}
            className={cx(styles.message, styles[bubbleClass(message.role)])}
          >
            <span className={styles.who}>
              {roleLabel(message.role)}
              <time dateTime={message.at}>{formatTime(message.at)}</time>
            </span>
            <p className={styles.body}>
              {message.role === 'USER' ? (
                message.content
              ) : (
                <WithTicketLinks text={message.content} />
              )}
            </p>
          </li>
        ))}

        {optimistic ? (
          <li className={cx(styles.message, styles.fromUser)}>
            <span className={styles.who}>
              Bạn
              <time dateTime={optimistic.at}>{formatTime(optimistic.at)}</time>
            </span>
            <p className={styles.body}>{optimistic.text}</p>
          </li>
        ) : null}

        {ask.isPending ? (
          <li className={cx(styles.message, styles.fromBot)} aria-live="polite">
            <span className={styles.who}>
              Trợ lý đang soạn câu trả lời
              {/*
                Đồng hồ KHÔNG được đọc lên: cả bong bóng này nằm trong vùng aria-live, nên mỗi giây
                trôi qua sẽ là một lần trình đọc màn hình đọc lại cả câu. Phần chữ đứng yên phía
                trên mới là thứ cần thông báo.
              */}
              <span className={styles.clock} aria-hidden="true">
                {waited}s
              </span>
            </span>
            {/*
              Ba chấm nhấp nháy thay cho khung xương: khung xương xám trên nền tối gần như vô hình,
              bong bóng trông như một hộp trống bị lỗi suốt lúc chờ.
            */}
            <span className={styles.typing} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </li>
        ) : null}

        {shownCard && sessionId ? (
          <li className={cx(styles.message, styles.fromBot, styles.cardItem)}>
            {shownCard.kind === 'CHOICES' ? (
              <ChoicesCard
                card={shownCard}
                busy={ask.isPending}
                onChoose={(value) => void send(value)}
              />
            ) : shownCard.kind === 'BOOKING_PROPOSAL' ? (
              <ProposalCard
                key={shownCard.id}
                card={shownCard}
                sessionId={sessionId}
                busy={ask.isPending}
                onResolved={(next) => {
                  if (next === null) setDismissedKey(cardKey(shownCard));
                  setActiveCard(next);
                }}
                onSend={(text) => void send(text)}
              />
            ) : shownCard.kind === 'PAYMENT' ? (
              <PaymentCard
                key={shownCard.orderId}
                card={shownCard}
                onRebook={(text) => void send(text)}
                onSettled={() => {
                  // Đơn đã trả hoặc đã đóng. KHÔNG giấu thẻ: chính thẻ này đang nói "đã nhận được
                  // thanh toán" kèm đường tới vé (hoặc "đơn đã hết hạn"), và đó là câu khách đang
                  // chờ — giấu đi thì tiền vừa chuyển mà màn hình trống trơn. Chỉ làm mới hội thoại
                  // để nhận lượt mới nếu backend có ghi.
                  void thread.refetch();
                }}
              />
            ) : null}
          </li>
        ) : null}
        {needsLogin ? (
          <li className={cx(styles.message, styles.fromBot, styles.cardItem)}>
            <div className={styles.card} role="status">
              <p className={styles.cardTitle}>Cần đăng nhập lại</p>
              <p className={styles.cardMeta}>
                Phiên đăng nhập của bạn đã hết hạn. Đăng nhập lại để mình tiếp tục giữ chỗ và tra
                đơn cho bạn — câu bạn vừa gõ vẫn còn trong ô nhập.
              </p>
              <Link className={styles.gateLink} href={loginHref}>
                Đăng nhập
              </Link>
            </div>
          </li>
        ) : null}
      </ol>

      {eventContext && !waitingForHuman ? (
        <div className={styles.quickActions}>
          <span className={styles.quickLabel}>{eventContext.eventTitle}</span>
          <button
            type="button"
            className={styles.chip}
            disabled={ask.isPending}
            onClick={() => void send(`Đặt vé ${eventContext.eventTitle}`)}
          >
            Đặt vé sự kiện này
          </button>
        </div>
      ) : null}

      {stillQueued ? (
        <p className={styles.handoffBanner} role="status">
          Đang chờ nhân viên hỗ trợ. Bạn cứ nhắn tiếp — nhân viên sẽ đọc được toàn bộ nội dung phía
          trên.
        </p>
      ) : handoff?.assignedAgentName ? (
        /*
          Đã có người nhận: nói TÊN người đó.

          Khách vừa chờ trong hàng đợi, nên thứ họ cần biết đầu tiên là đã có người thật đọc tin của
          mình — và một cái tên nói điều đó rõ hơn mọi cách diễn đạt khác. Dải này thay hẳn câu "đang
          chờ", chứ không nằm thêm bên cạnh: hai câu cùng lúc thì câu nào cũng mất nghĩa.
        */
        <p className={styles.handoffBanner} role="status">
          <strong>{handoff.assignedAgentName}</strong> từ bộ phận hỗ trợ đang trả lời bạn.
        </p>
      ) : null}

      <div className={styles.composer}>
        <label className={styles.label} htmlFor="support-message">
          Tin nhắn
        </label>
        <textarea
          id="support-message"
          className={styles.input}
          rows={2}
          maxLength={2000}
          value={draft}
          placeholder={waitingForHuman ? 'Nhắn cho nhân viên hỗ trợ…' : 'Nhập câu hỏi của bạn…'}
          onChange={(event) => setDraft(event.target.value)}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
            if (enterWhileComposing.current) {
              enterWhileComposing.current = false;
              setSendQueued(true);
            }
          }}
          onKeyDown={(event) => {
            // Enter gửi, Shift+Enter xuống dòng — quy ước quen của mọi khung chat. Thiếu nó thì
            // người dùng phải rời bàn phím để bấm nút sau mỗi câu.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (composing.current || event.nativeEvent.isComposing) {
                enterWhileComposing.current = true;
                return;
              }
              void send();
            }
          }}
        />
        <div className={styles.actions}>
          <Button onClick={() => void send()} loading={ask.isPending} disabled={!draft.trim()}>
            Gửi
          </Button>

          {/*
            Nút này tồn tại song song với việc nhận ý định trong câu chữ ở backend, và phục vụ một
            nhóm người khác: người đi tìm một cái nút thay vì đoán ra đúng cách diễn đạt.
          */}
          {!waitingForHuman && sessionId ? (
            <Button
              variant="secondary"
              loading={requestHuman.isPending}
              onClick={async () => {
                try {
                  await requestHuman.mutateAsync(sessionId);
                } catch (error) {
                  toast.showError(error instanceof ApiError ? error : null);
                }
              }}
            >
              Gặp nhân viên
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * Phiên chat sống trong `sessionStorage`, không phải `localStorage`.
 *
 * Một cuộc hỏi đáp hỗ trợ kết thúc khi khách đóng tab; giữ lâu hơn nghĩa là máy dùng chung sẽ mở
 * lại hội thoại của người trước, trong đó có mã đơn và số tiền.
 */
const SESSION_KEY = 'nexaticket.support.session';

type ProposalState =
  | { kind: 'open' }
  | { kind: 'confirming' }
  | { kind: 'expired' }
  | { kind: 'rejected'; detail: string };

/**
 * Thẻ "Đề xuất đặt vé": tóm tắt, tổng tiền, đồng hồ, hai nút.
 *
 * Mọi chữ trên thẻ lấy từ `card` (dữ liệu backend dựng từ catalog), không từ câu trả lời của mô
 * hình. Bấm Đồng ý là lời gọi tất định tới endpoint xác nhận; thành công thì thẻ này được thay
 * bằng thẻ thanh toán (`onResolved(action)`), huỷ hay hết hạn thì biến mất (`onResolved(null)`).
 *
 * Thẻ không tự phục hồi sau khi tải lại trang ở story này — thẻ là dữ liệu của một lượt; sau tải
 * lại, `ChatThread.action` (story 1.7) là nguồn dựng lại.
 */
function ProposalCard({
  card,
  sessionId,
  busy,
  onResolved,
  onSend,
}: {
  card: BookingProposalCard;
  sessionId: string;
  /** Khách đang gửi câu mới: tạm khoá nút để không bấm Đồng ý đúng lúc một lượt khác đang chạy. */
  busy: boolean;
  onResolved: (next: ActionCard | null) => void;
  /** Gửi một câu thay khách — "Đổi lựa chọn": server huỷ đề xuất và hỏi lại hạng vé bằng chip. */
  onSend: (text: string) => void;
}) {
  const toast = useToast();
  const confirm = useConfirmProposal();
  const cancel = useCancelProposal();
  const [state, setState] = useState<ProposalState>({ kind: 'open' });
  const remaining = useCountdownSeconds(card.expiresAt);

  // Đồng hồ về 0 thì thẻ tự chuyển hết hạn — không gọi API: server tự biết, và một lời gọi chỉ để
  // nhận 410 là một lời gọi vô ích.
  useEffect(() => {
    if (remaining === 0 && state.kind === 'open') setState({ kind: 'expired' });
  }, [remaining, state.kind]);

  async function onConfirm() {
    setState({ kind: 'confirming' });
    try {
      const confirmation = await confirm.mutateAsync({ proposalId: card.id, sessionId });
      onResolved(confirmation.action);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setState({ kind: 'open' });
        toast.showError(null);
        return;
      }
      switch (error.code) {
        case 'PROPOSAL_ALREADY_CONFIRMED': {
          // Bấm hai lần, hoặc một tab khác đã bấm: đơn đã có, hiện lại thẻ thanh toán từ meta.
          const action = error.meta?.action as PaymentCardData | undefined;
          const order = error.meta?.order as
            | {
                orderId: string;
                orderNumber: string;
                totalVnd: number;
                checkoutUrl?: string | null;
                paymentExpiresAt?: string | null;
              }
            | undefined;
          if (action?.kind === 'PAYMENT') {
            onResolved(action);
          } else if (order) {
            onResolved({
              kind: 'PAYMENT',
              orderId: order.orderId,
              orderNumber: order.orderNumber,
              totalVnd: order.totalVnd,
              vietQrPayload: null,
              paymentReference: null,
              checkoutUrl: order.checkoutUrl ?? null,
              paymentExpiresAt: order.paymentExpiresAt ?? null,
            });
          } else {
            onResolved(null);
          }
          return;
        }
        case 'PROPOSAL_EXPIRED':
          setState({ kind: 'expired' });
          return;
        case 'BOOKING_REJECTED':
          // Server đã huỷ đề xuất: nút Đồng ý không còn ý nghĩa, chỉ còn cách hỏi lại trợ lý.
          setState({
            kind: 'rejected',
            detail: error.detail ?? 'Không giữ được chỗ cho đề xuất này.',
          });
          return;
        default:
          setState({ kind: 'open' });
          toast.showError(error);
      }
    }
  }

  async function onCancel() {
    try {
      await cancel.mutateAsync({ proposalId: card.id, sessionId });
      onResolved(null);
    } catch (error) {
      // 404/410: đề xuất không còn — kết quả khách muốn đã có. Mã khác thì báo.
      if (error instanceof ApiError && (error.status === 404 || error.status === 410)) {
        onResolved(null);
        return;
      }
      toast.showError(error instanceof ApiError ? error : null);
    }
  }

  const locked = busy || state.kind !== 'open';

  return (
    <div className={styles.card}>
      <p className={styles.cardTitle}>Đề xuất đặt vé</p>
      <p className={styles.cardMeta}>{card.summary}</p>
      <p className={styles.cardTotal}>Tổng {formatVnd(card.totalVnd)}</p>

      {state.kind === 'expired' ? (
        <>
          <p className={styles.cardDone} role="status">
            Đề xuất đã hết hạn — chưa giữ chỗ nào. Đặt lại một cú bấm nhé.
          </p>
          <div className={styles.cardActions}>
            {/* Server dựng lại đúng sự kiện, suất, hạng và số vé của đề xuất vừa hết hạn (ChatBookingFlow). */}
            <Button disabled={busy} onClick={() => onSend(REBOOK)}>
              Đặt lại
            </Button>
          </div>
        </>
      ) : state.kind === 'rejected' ? (
        <>
          <p className={styles.cardError} role="status">
            {state.detail}
          </p>
          <div className={styles.cardActions}>
            <Button variant="secondary" disabled={busy} onClick={() => onSend(CHANGE_SELECTION)}>
              Chọn hạng khác
            </Button>
          </div>
        </>
      ) : (
        <>
          {/* Đồng hồ ngoài vùng aria-live, cùng lý do với `.clock` ở trên. */}
          <p
            className={cx(styles.cardTimer, remaining <= 60 ? styles.cardTimerWarn : undefined)}
            aria-hidden="true"
          >
            Còn {formatMmSs(remaining)}
          </p>
          <p className={styles.cardHint}>
            Bấm <strong>Đồng ý</strong> để mình giữ chỗ. Muốn đổi, cứ nhắn (vd. “đổi thành 3 vé”, “loại rẻ hơn”).
          </p>
          <div className={styles.cardActions}>
            <Button
              onClick={() => void onConfirm()}
              loading={state.kind === 'confirming'}
              disabled={locked}
            >
              Đồng ý
            </Button>
            <Button variant="secondary" onClick={() => onSend(CHANGE_SELECTION)} disabled={locked}>
              Đổi lựa chọn
            </Button>
            <Button
              variant="secondary"
              onClick={() => void onCancel()}
              loading={cancel.isPending}
              disabled={locked}
            >
              Huỷ
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Câu nút "Đổi lựa chọn" gửi đi. Server nhận đúng câu này (ChatBookingFlow): huỷ đề xuất đang mở và hỏi
 * lại hạng vé, giữ sự kiện, suất và số vé.
 */
const CHANGE_SELECTION = 'Đổi lựa chọn';

/**
 * Câu nút "Đặt lại" (đề xuất hết hạn) gửi đi. Server nhận đúng câu này: dựng lại đề xuất giống hệt từ đề xuất
 * gần nhất của phiên — không hỏi lại sự kiện, suất, hạng hay số vé.
 */
const REBOOK = 'Đặt lại như cũ';

/**
 * Thẻ chip: trợ lý cần khách chọn sự kiện, suất, hạng vé hoặc số vé.
 *
 * Bấm chip là gửi `value` như một tin nhắn — server đối chiếu với đúng danh sách chip vừa hiện, nên
 * chip gửi nguyên văn. Giá và số chỗ trên chip (`hint`) là dữ liệu catalog/inventory, không do mô
 * hình viết. Khoá cả thẻ trong lúc một lượt đang chạy: bấm hai chip liền tay là hai lựa chọn chồng nhau.
 */
function ChoicesCard({
  card,
  busy,
  onChoose,
}: {
  card: ChoicesCardData;
  busy: boolean;
  onChoose: (value: string) => void;
}) {
  return (
    <div className={styles.card}>
      <p className={styles.cardTitle}>{card.prompt}</p>
      <div className={styles.chips} role="group" aria-label={card.prompt}>
        {card.options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={styles.choice}
            disabled={busy}
            onClick={() => onChoose(option.value)}
          >
            <span className={styles.choiceLabel}>{option.label}</span>
            {option.hint ? <span className={styles.choiceHint}>{option.hint}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Khoá nhận dạng một thẻ, để nhớ thẻ nào khách đã đóng. */
function cardKey(card: ActionCard): string {
  switch (card.kind) {
    case 'BOOKING_PROPOSAL':
      return `proposal:${card.id}`;
    case 'PAYMENT':
      return `order:${card.orderId}`;
    default:
      return `choices:${card.step}:${card.options.map((o) => o.value).join('|')}`;
  }
}

/** "mm:ss" cho đồng hồ trên thẻ. */
function formatMmSs(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Số giây còn lại tới một mốc, không âm.
 *
 * Tính từ mốc thời gian mỗi nhịp, cùng lý do với `useElapsedSeconds`: tab nền bị hãm interval nên
 * đếm bằng biến tăng dần sẽ sai.
 */
function useCountdownSeconds(deadline: string): number {
  const compute = () => Math.max(0, Math.round((new Date(deadline).getTime() - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(compute);

  useEffect(() => {
    setSeconds(compute());
    const timer = window.setInterval(() => setSeconds(compute()), 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `compute` chỉ phụ thuộc `deadline`
  }, [deadline]);

  return seconds;
}

/**
 * Đường dẫn sự kiện trong tin nhắn, dạng `/events/<slug>`.
 *
 * Bám sát: slug của catalog chỉ gồm chữ thường, số và dấu gạch ngang, nên mẫu này không quét lan
 * sang chữ liền sau. Phần `(?![\w-])` chặn việc cắt mất một nửa slug dài.
 */
const EVENT_PATH = /\/events\/([a-z0-9-]+)(?![\w-])/g;

/**
 * Hiện tin nhắn của trợ lý, biến đường dẫn sự kiện thành liên kết bấm được.
 *
 * <h3>Vì sao dựng liên kết từ CHỮ, không từ một danh sách kèm theo</h3>
 *
 * Câu trả lời được lưu vào lịch sử hội thoại dưới dạng chữ. Nếu danh sách sự kiện đi riêng bên cạnh
 * phản hồi của lượt đó, thì sau khi khách chuyển trang và hội thoại được đọc lại từ cơ sở dữ liệu,
 * mọi liên kết biến mất — chỗ bấm chỉ tồn tại đúng một lượt rồi mất. Đường dẫn nằm trong chính chữ
 * thì nó sống đúng bằng tuổi của tin nhắn.
 *
 * <p>Backend là nơi gắn đường dẫn ấy vào (xem `SupportAgentPrompts.withTicketLinks`), nên mọi slug
 * xuất hiện ở đây đều đến từ catalog — không phải slug mô hình tự dựng, loại dẫn tới trang 404.
 */
/**
 * Chữ đậm kiểu markdown (`**…**`) thành `<strong>`.
 *
 * Mô hình và cả câu hệ thống ("bấm **Đồng ý**") viết chữ đậm bằng markdown; bong bóng chat hiện chữ thô
 * nên khách thấy nguyên các dấu sao. Chỉ nhận đúng cặp `**` trên cùng một dòng — không dựng HTML từ chữ
 * của mô hình, nên không mở đường cho nội dung lạ.
 */
const BOLD = /\*\*([^*\n]+?)\*\*/g;

function WithBold({ text }: { text: string }) {
  const out: Array<string | { bold: string }> = [];
  let cursor = 0;
  for (const match of text.matchAll(BOLD)) {
    const inner = match[1];
    if (!inner) continue;
    const at = match.index ?? 0;
    if (at > cursor) out.push(text.slice(cursor, at));
    out.push({ bold: inner });
    cursor = at + match[0].length;
  }
  if (out.length === 0) return <>{text}</>;
  if (cursor < text.length) out.push(text.slice(cursor));
  return (
    <>
      {out.map((part, index) =>
        typeof part === 'string' ? part : <strong key={`b-${index}`}>{part.bold}</strong>,
      )}
    </>
  );
}

export function WithTicketLinks({ text }: { text: string }) {
  const parts: Array<string | { slug: string }> = [];
  let cursor = 0;

  for (const match of text.matchAll(EVENT_PATH)) {
    const slug = match[1];
    // `noUncheckedIndexedAccess` coi nhóm bắt được là có thể undefined — đúng về kiểu, dù mẫu này
    // luôn có nhóm 1 khi đã khớp. Bỏ qua thay vì dùng `!`: một lần khớp không có slug thì không có
    // gì để dẫn tới, và giữ nguyên chữ vẫn đọc được.
    if (!slug) continue;
    const at = match.index ?? 0;
    // Nút mua đứng dòng riêng, nên gạch nối "Tên sự kiện — " trước nó thành thừa: bỏ đi.
    if (at > cursor) parts.push(text.slice(cursor, at).replace(/\s*[—–-]\s*$/u, ''));
    parts.push({ slug });
    cursor = at + match[0].length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  // Nút đã là một dòng riêng: dấu xuống dòng ngay sau nó thành một dòng trống thừa.
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    if (typeof part === 'string' && typeof parts[i - 1] !== 'string') {
      parts[i] = part.replace(/^\n/, '');
    }
  }

  // Không có đường dẫn nào: trả lại đúng chuỗi gốc, không bọc thêm thẻ nào. Phần lớn tin nhắn rơi
  // vào nhánh này — câu trả lời về chính sách không có sự kiện nào để dẫn tới.
  if (parts.length === 1 && typeof parts[0] === 'string') {
    return <WithBold text={text} />;
  }

  return (
    <>
      {parts.map((part, index) =>
        typeof part === 'string' ? (
          <WithBold key={`t-${index}`} text={part} />
        ) : (
          <Link
            key={`${part.slug}-${index}`}
            href={`/events/${part.slug}`}
            className={styles.ticketLink}
          >
            Chọn chỗ và mua vé
          </Link>
        ),
      )}
    </>
  );
}

/**
 * Số giây đã chờ của lượt đang gửi.
 *
 * Đếm bằng mốc thời gian chứ không bằng biến tăng dần: trình duyệt hãm `setInterval` ở tab nền
 * xuống một lần mỗi phút, nên đếm theo nhịp sẽ báo "18s" cho một lượt đã chạy hai phút — con số
 * sai còn tệ hơn không có con số nào.
 */
function useElapsedSeconds(active: boolean): number {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!active) {
      setSeconds(0);
      return;
    }

    const startedAt = Date.now();
    setSeconds(0);
    const timer = window.setInterval(() => {
      setSeconds(Math.round((Date.now() - startedAt) / 1000));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [active]);

  return seconds;
}

function roleLabel(role: ChatMessage['role']): string {
  switch (role) {
    case 'USER':
      return 'Bạn';
    case 'AGENT':
      return 'Nhân viên hỗ trợ';
    default:
      return 'Trợ lý';
  }
}

function bubbleClass(role: ChatMessage['role']): 'fromUser' | 'fromAgent' | 'fromBot' {
  switch (role) {
    case 'USER':
      return 'fromUser';
    case 'AGENT':
      return 'fromAgent';
    default:
      return 'fromBot';
  }
}
