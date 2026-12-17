// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type * as TsSdk from '@nexaticket/ts-sdk';
import type * as Ui from '@nexaticket/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Kéo một khu trên trình sửa sơ đồ.
 *
 * Lỗi đã gặp: mỗi nhịp di chuột đổi bản nháp, bản xem trước đổi khoá truy vấn, khung vẽ bị thay
 * bằng khung chờ và cú kéo đứt — ban tổ chức thấy khu "không kéo được". Test giữ hai điều: khu đi
 * theo chuột ngay (không chờ server), và chỉ khi thả chuột thì toạ độ mới vào bản nháp.
 */
const drafts: unknown[] = [];

const plan = {
  venueName: 'Sân test',
  stage: { shape: 'RECTANGLE', x: 0, y: -7, width: 24, height: 4 },
  bounds: { minX: -12, minY: -9, maxX: 12, maxY: 11 },
  zones: [
    {
      zoneCode: 'A',
      name: 'Khu A',
      kind: 'SEATED',
      seatCount: 20,
      layoutShape: 'GRID',
      layout: { shape: 'GRID', originX: 0, originY: 0, rotationDeg: 0 },
      outline: [
        { x: -5.5, y: -0.7 },
        { x: 5.5, y: -0.7 },
        { x: 5.5, y: 2.1 },
        { x: -5.5, y: 2.1 },
      ],
    },
  ],
};

vi.mock('@nexaticket/ts-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof TsSdk>();
  return {
    ...actual,
    useConfigureVenueZones: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useFloorPlanPreview: (_org: string, _venue: string, draft: unknown) => {
      drafts.push(draft);
      return { isPending: false, isError: false, data: plan, refetch: vi.fn() };
    },
  };
});

vi.mock('@nexaticket/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof Ui>();
  return {
    ...actual,
    // Bỏ trễ để bản nháp mới tới hook xem trước ngay trong test.
    useDebouncedValue: <T,>(value: T) => value,
    useToast: () => ({ show: vi.fn(), showError: vi.fn() }),
  };
});

const { FloorPlanEditor } = await import('../FloorPlanEditor');

describe('FloorPlanEditor — kéo khu', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    drafts.length = 0;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('khu đi theo chuột ngay, toạ độ vào bản nháp khi thả', () => {
    const venue = {
      id: 'v1',
      name: 'Sân test',
      city: 'HCM',
      capacity: 20,
      stage: null,
      zones: [
        {
          id: 'z1',
          zoneCode: 'A',
          name: 'Khu A',
          kind: 'SEATED',
          rowCount: 2,
          seatsPerRow: 10,
          capacity: null,
          seatCount: 20,
          layout: null,
        },
      ],
    };
    act(() => {
      root.render(
        <FloorPlanEditor organizationId="o1" venue={venue as never} onSaved={() => {}} />,
      );
    });

    const svg = container.querySelector('svg')!;
    // 1 px màn hình = 0,1 đơn vị mặt bằng ở cả hai trục.
    const width = plan.bounds.maxX - plan.bounds.minX + 4;
    const height = plan.bounds.maxY - plan.bounds.minY + 4;
    svg.getBoundingClientRect = () =>
      ({
        width: width * 10,
        height: height * 10,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        toJSON() {},
      }) as DOMRect;

    const path = container.querySelector('path')!;
    const group = path.parentElement!;
    const fire = (target: Element, type: string, x: number, y: number) =>
      act(() => {
        const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
        Object.defineProperty(event, 'pointerId', { value: 1 });
        target.dispatchEvent(event);
      });

    fire(path, 'pointerdown', 100, 100);
    fire(svg, 'pointermove', 150, 120);

    // Dời 50 px ngang, 20 px dọc = 5 và 2 đơn vị — vẽ ngay, chưa đụng bản nháp.
    expect(group.getAttribute('transform')).toBe('translate(5 2)');
    const midDraft = drafts.at(-1) as { zones: Array<{ layout?: unknown }> };
    expect(midDraft.zones[0]!.layout).toBeUndefined();

    fire(svg, 'pointerup', 150, 120);
    const finalDraft = drafts.at(-1) as {
      zones: Array<{ layout?: { originX: number; originY: number } }>;
    };
    expect(finalDraft.zones[0]!.layout).toMatchObject({ originX: 5, originY: 2 });
  });

  const twoZoneVenue = {
    id: 'v2',
    name: 'Sân test',
    city: 'HCM',
    capacity: 40,
    stage: null,
    zones: [
      {
        id: 'z1',
        zoneCode: 'A',
        name: 'Khu A',
        kind: 'SEATED',
        rowCount: 2,
        seatsPerRow: 10,
        capacity: null,
        seatCount: 20,
        layout: null,
      },
      {
        id: 'z2',
        zoneCode: 'STAGE',
        name: 'Stage',
        kind: 'STANDING',
        rowCount: null,
        seatsPerRow: null,
        capacity: 20,
        seatCount: 0,
        layout: null,
      },
    ],
  };

  const button = (text: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text));

  it('báo còn khu chưa đặt vị trí nên chưa có 3D; ghim xong thì hết báo', () => {
    act(() => {
      root.render(
        <FloorPlanEditor
          organizationId="o1"
          venue={{ ...twoZoneVenue, zones: [twoZoneVenue.zones[0]] } as never}
          onSaved={() => {}}
        />,
      );
    });
    const status = () => container.querySelector('[role="status"]')!.textContent ?? '';
    expect(status()).toContain('Còn 1 khu chưa đặt vị trí (A)');
    expect(status()).toContain('chưa có Góc nhìn 3D');

    act(() => button('Ghim tại chỗ này')!.click());
    expect(status()).toContain('Mọi khu đã có vị trí');
    const draft = drafts.at(-1) as {
      zones: Array<{ layout?: { originX: number; originY: number } }>;
    };
    expect(draft.zones[0]!.layout).toMatchObject({ originX: 0, originY: 0 });
  });

  it('xoá khu khỏi bản nháp sau khi xác nhận; khu cuối cùng không có nút xoá', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    act(() => {
      root.render(
        <FloorPlanEditor organizationId="o1" venue={twoZoneVenue as never} onSaved={() => {}} />,
      );
    });
    act(() => button('STAGE')!.click());
    act(() => button('Xoá khu STAGE')!.click());

    expect(confirm).toHaveBeenCalled();
    const draft = drafts.at(-1) as { zones: Array<{ zoneCode: string }> };
    expect(draft.zones.map((zone) => zone.zoneCode)).toEqual(['A']);
    expect(button('Xoá khu')).toBeUndefined();
    confirm.mockRestore();
  });
});
