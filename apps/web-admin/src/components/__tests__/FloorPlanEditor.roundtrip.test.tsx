// @vitest-environment jsdom
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  useQuery,
} from '@tanstack/react-query';
import type * as TsSdk from '@nexaticket/ts-sdk';
import type * as Ui from '@nexaticket/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Draft = { zones: Array<{ zoneCode: string; layout?: { originX: number; originY: number } }> };

/** Server giả: khu có layout đứng tại đó, khu chưa có thì xếp cột dưới sân khấu. */
function fakePreview(draft: Draft) {
  let cursor = 0;
  return {
    venueName: 'Sân',
    stage: { shape: 'RECTANGLE', x: 0, y: -7, width: 24, height: 4 },
    bounds: { minX: -20, minY: -9, maxX: 20, maxY: 20 },
    zones: draft.zones.map((zone) => {
      const x = zone.layout?.originX ?? 0;
      const y = zone.layout?.originY ?? (cursor += 4) - 4;
      return {
        zoneCode: zone.zoneCode,
        name: zone.zoneCode,
        kind: 'SEATED',
        seatCount: 20,
        layoutShape: 'GRID',
        layout: { shape: 'GRID', originX: x, originY: y, rotationDeg: 0 },
        outline: [
          { x: x - 5, y },
          { x: x + 5, y },
          { x: x + 5, y: y + 2 },
          { x: x - 5, y: y + 2 },
        ],
      };
    }),
  };
}

vi.mock('@nexaticket/ts-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof TsSdk>();
  return {
    ...actual,
    useConfigureVenueZones: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useFloorPlanPreview: (_o: string, _v: string, draft: Draft) => {
      const r = useQuery({
        queryKey: ['preview', JSON.stringify(draft)],
        queryFn: () => new Promise((resolve) => setTimeout(() => resolve(fakePreview(draft)), 50)),
        placeholderData: keepPreviousData,
      });
      return r;
    },
  };
});

vi.mock('@nexaticket/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof Ui>();
  return { ...actual, useToast: () => ({ show: vi.fn(), showError: vi.fn() }) };
});

const { FloorPlanEditor } = await import('../FloorPlanEditor');

// Từng nhịp ngắn: cập nhật trạng thái phát ra trong một `act` chỉ được vẽ khi `act` ấy kết thúc.
async function sleep(ms: number) {
  for (let waited = 0; waited < ms; waited += 25) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 25)));
  }
}

describe('FloorPlanEditor — kéo rồi chờ server vẽ lại', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('khu ở lại chỗ thả sau khi bản xem trước mới về', async () => {
    const venue = {
      id: 'v1',
      name: 'Sân',
      city: 'HCM',
      capacity: 40,
      stage: null,
      zones: ['A', 'B'].map((code) => ({
        id: code,
        zoneCode: code,
        name: code,
        kind: 'SEATED',
        rowCount: 2,
        seatsPerRow: 10,
        capacity: null,
        seatCount: 20,
        layout: null,
      })),
    };
    const client = new QueryClient();
    act(() => {
      root.render(
        <QueryClientProvider client={client}>
          <FloorPlanEditor organizationId="o" venue={venue as never} onSaved={() => {}} />
        </QueryClientProvider>,
      );
    });
    await sleep(400);

    const svg = container.querySelector('svg')!;
    svg.getBoundingClientRect = () =>
      ({
        width: 440,
        height: 330,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        toJSON() {},
      }) as DOMRect;
    const pathOf = (code: string) =>
      [...container.querySelectorAll('path')].find((p) =>
        p.querySelector('title')?.textContent?.startsWith(code),
      )!;
    const fire = (target: Element, type: string, x: number, y: number) =>
      act(() => {
        const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
        Object.defineProperty(event, 'pointerId', { value: 1 });
        target.dispatchEvent(event);
      });

    const before = pathOf('A').getAttribute('d');
    fire(pathOf('A'), 'pointerdown', 100, 100);
    fire(svg, 'pointermove', 40, 100);
    fire(svg, 'pointerup', 40, 100);
    await sleep(2500);

    const after = pathOf('A');
    // Sau khi server trả lời: không còn độ dời tạm, và đường bao đã ở chỗ mới.
    expect(after.parentElement!.getAttribute('transform')).toBeNull();
    expect(after.getAttribute('d')).not.toBe(before);
    expect(after.getAttribute('d')).toContain('M -11');
  });
});
