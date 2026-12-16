'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cx } from '../cx';
import styles from './select-menu.module.css';

export interface SelectMenuOption<V extends string | number = string> {
  value: V;
  label: string;
}

export interface SelectMenuProps<V extends string | number = string> {
  options: readonly SelectMenuOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Tên của ô chọn cho trình đọc màn hình, ví dụ "Số dòng mỗi trang". */
  label: string;
  /** Nhãn hiện trên nút khi `value` không nằm trong `options`. */
  fallbackLabel?: string;
  /** Biểu tượng nhỏ đứng trước nhãn trên nút. */
  icon?: ReactNode;
  /** Mép popover canh theo mép nào của nút. Ô nằm sát lề phải thì dùng `end`. */
  align?: 'start' | 'end';
  className?: string;
  buttonClassName?: string;
}

/** Gấp chữ cho tìm-theo-chữ-cái: bỏ dấu, `đ` → `d`. Gõ "d" khớp "Đà Nẵng". */
function fold(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd');
}

/**
 * Ô chọn một giá trị, tự vẽ thay cho `<select>` gốc.
 *
 * Danh sách xổ xuống của `<select>` do hệ điều hành vẽ: không theo nền tối và bo góc của giao
 * diện, và tô mục đang chọn bằng xanh nhạt chữ xám gần như không đọc được. Dùng cho ô chọn nằm
 * giữa giao diện (cỡ trang, thành phố); ô chọn trong form vẫn dùng `Select` gốc.
 *
 * Theo mẫu "listbox có nút bật" của WAI-ARIA: nút mang `aria-haspopup="listbox"`, focus chuyển
 * vào listbox, mục đang trỏ báo qua `aria-activedescendant`. Bàn phím: ↑/↓ trên nút để mở; trong
 * danh sách ↑/↓, Home/End, gõ chữ cái đầu để nhảy, Enter/Space chọn, Esc/Tab đóng. Bấm ra ngoài
 * cũng đóng. Sát đáy màn hình mà phía trên rộng hơn thì popover lật lên trên.
 */
export function SelectMenu<V extends string | number = string>({
  options,
  value,
  onChange,
  label,
  fallbackLabel,
  icon,
  align = 'start',
  className,
  buttonClassName,
}: SelectMenuProps<V>) {
  const selectedIndex = options.findIndex((option) => option.value === value);
  const currentLabel =
    selectedIndex >= 0 ? options[selectedIndex]!.label : (fallbackLabel ?? String(value));

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [placement, setPlacement] = useState<'bottom' | 'top'>('bottom');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (index: number) => `${baseId}-opt-${index}`;

  const openList = () => {
    setActive(Math.max(selectedIndex, 0));
    setPlacement('bottom');
    setOpen(true);
  };

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const choose = (index: number) => {
    const option = options[index];
    close(true);
    if (option && option.value !== value) onChange(option.value);
  };

  // Đo trước khi vẽ: không đủ chỗ bên dưới mà bên trên rộng hơn thì lật lên.
  useLayoutEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const list = listRef.current;
    if (!root || !list) return;
    const rect = root.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom;
    if (below < list.offsetHeight + 8 && rect.top > below) setPlacement('top');
  }, [open]);

  // Mở ra thì đưa focus vào listbox để phím mũi tên chạy ngay.
  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  // Mục đang trỏ luôn nằm trong khung nhìn của danh sách có giới hạn chiều cao.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${baseId}-opt-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, baseId]);

  // Bấm ra ngoài thì đóng, không giành focus về nút (người dùng đang bấm vào chỗ khác).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openList();
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const last = options.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActive((index) => Math.min(index + 1, last));
        return;
      case 'ArrowUp':
        event.preventDefault();
        setActive((index) => Math.max(index - 1, 0));
        return;
      case 'Home':
        event.preventDefault();
        setActive(0);
        return;
      case 'End':
        event.preventDefault();
        setActive(last);
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        choose(active);
        return;
      case 'Escape':
        event.preventDefault();
        close(true);
        return;
      case 'Tab':
        close(false);
        return;
      default: {
        // Gõ một ký tự: nhảy tới mục kế tiếp bắt đầu bằng ký tự đó.
        if (event.key.length !== 1) return;
        const key = fold(event.key);
        if (!key.trim()) return;
        for (let step = 1; step <= options.length; step += 1) {
          const index = (active + step) % options.length;
          if (fold(options[index]!.label).startsWith(key)) {
            setActive(index);
            return;
          }
        }
      }
    }
  };

  return (
    <div ref={rootRef} className={cx(styles.root, className)} data-open={open}>
      <button
        ref={buttonRef}
        type="button"
        className={cx(styles.button, buttonClassName)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${currentLabel}`}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onButtonKeyDown}
      >
        {icon ? (
          <span className={styles.icon} aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <span className={styles.value}>{currentLabel}</span>
        <svg
          className={styles.chevron}
          width="14"
          height="14"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open ? (
        <ul
          ref={listRef}
          id={listId}
          className={styles.list}
          data-align={align}
          data-placement={placement}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={optionId(active)}
          onKeyDown={onListKeyDown}
        >
          {options.map((option, index) => {
            const selected = index === selectedIndex;
            return (
              <li
                key={String(option.value)}
                id={optionId(index)}
                role="option"
                aria-selected={selected}
                className={styles.option}
                data-active={index === active}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span className={styles.optionLabel}>{option.label}</span>
                {selected ? (
                  <svg
                    className={styles.check}
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                  >
                    <path
                      d="M3.5 8.5l3 3 6-7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
