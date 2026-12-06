'use client';

import { listPublicEvents, useApiClient, type PublicEventCard } from '@nexaticket/ts-sdk';
import { formatDate } from '@nexaticket/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import styles from './site.module.css';

/** Gõ ít hơn chừng này ký tự thì chưa gợi ý — một chữ cái khớp gần như mọi sự kiện. */
const MIN_CHARS = 2;
/** Chờ người dùng ngừng gõ rồi mới hỏi, để không bắn một request cho mỗi phím. */
const DEBOUNCE_MS = 250;
const MAX_SUGGESTIONS = 6;

/**
 * Ô tìm kiếm toàn cục ở header, có gợi ý khi gõ.
 *
 * Vẫn là `<form method="get">` trỏ thẳng vào `/events`: Enter là ra trang kết quả đầy đủ, chạy
 * được cả khi JavaScript chưa tải xong, và từ khoá nằm trên URL nên chia sẻ được.
 *
 * Gợi ý là lớp phủ thêm theo mẫu combobox của WAI-ARIA: mũi tên lên/xuống chọn dòng, Enter mở sự
 * kiện đang chọn (không chọn dòng nào thì Enter gửi form như cũ), Esc đóng danh sách. Tìm không
 * dấu dùng chung backend với trang kết quả — gõ "trinh" ra "Trịnh".
 *
 * `useSearchParams` để giữ từ khoá trong ô sau khi trang kết quả tải xong — layout của App Router
 * không nhận `searchParams`, nên không lấy được ở phía server.
 */
export function SearchBox() {
  const urlQuery = useSearchParams().get('q') ?? '';
  const [text, setText] = useState(urlQuery);
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const router = useRouter();
  const client = useApiClient();
  const listId = useId();

  // Điều hướng sang trang kết quả khác → ô hiện đúng từ khoá của trang đó.
  useEffect(() => {
    setText(urlQuery);
    setOpen(false);
  }, [urlQuery]);

  useEffect(() => {
    const trimmed = text.trim();
    const timer = setTimeout(() => setDebounced(trimmed), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const enabled = debounced.length >= MIN_CHARS;
  const { data, isFetching } = useQuery({
    queryKey: ['search-suggestions', debounced],
    queryFn: () => listPublicEvents(client, { query: debounced, size: MAX_SUGGESTIONS }),
    enabled,
    staleTime: 60_000,
  });

  const suggestions: PublicEventCard[] = enabled ? (data?.items ?? []) : [];
  const total = enabled ? (data?.total ?? 0) : 0;
  const showList =
    open && enabled && (suggestions.length > 0 || (!isFetching && data !== undefined));

  function go(event: PublicEventCard) {
    setOpen(false);
    router.push(`/events/${event.slug}`);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
      return;
    }
    if (!showList || suggestions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === 'Enter' && active >= 0) {
      const chosen = suggestions[active];
      if (chosen) {
        event.preventDefault();
        go(chosen);
      }
    }
  }

  return (
    <form className={styles.search} role="search" action="/events" onSubmit={() => setOpen(false)}>
      <span className={styles.searchIcon} aria-hidden="true">
        ⌕
      </span>
      <input
        className={styles.searchInput}
        type="search"
        name="q"
        value={text}
        autoComplete="off"
        placeholder="Tìm sự kiện, nghệ sĩ, địa điểm…"
        aria-label="Tìm sự kiện"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        // Trễ một nhịp để cú bấm vào một gợi ý kịp chạy trước khi danh sách đóng.
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
      />

      {showList ? (
        <ul id={listId} className={styles.suggestions} role="listbox" aria-label="Gợi ý sự kiện">
          {suggestions.length === 0 ? (
            <li className={styles.suggestionEmpty} role="presentation">
              Không có sự kiện nào khớp “{debounced}”.
            </li>
          ) : (
            suggestions.map((event, index) => (
              <li
                key={event.slug}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className={styles.suggestion}
                data-active={index === active || undefined}
                onMouseDown={(mouse) => mouse.preventDefault()}
                onClick={() => go(event)}
                onMouseEnter={() => setActive(index)}
              >
                <span className={styles.suggestionTitle}>{event.title}</span>
                <span className={styles.suggestionMeta}>
                  {[
                    event.nextSessionAt ? formatDate(event.nextSessionAt) : null,
                    event.venueName ?? event.city,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))
          )}
          {total > suggestions.length ? (
            <li role="presentation" className={styles.suggestionAll}>
              <button type="submit" className={styles.suggestionAllButton}>
                Xem tất cả {total} kết quả
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </form>
  );
}
