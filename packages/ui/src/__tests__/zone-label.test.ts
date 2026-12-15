import { describe, expect, it } from 'vitest';
import { placeZoneLabel, pointInPolygon, shortZoneName } from '../components/zone-label';

/** Dải cung như backend sinh cho khu ARC: tâm (0,0), bán kính r1→r2, góc a1→a2 (độ). */
function arc(r1: number, r2: number, a1: number, a2: number, steps = 8) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((a1 + ((a2 - a1) * i) / steps) * Math.PI) / 180;
    pts.push({ x: r1 * Math.cos(a), y: r1 * Math.sin(a) });
  }
  for (let i = steps; i >= 0; i--) {
    const a = ((a1 + ((a2 - a1) * i) / steps) * Math.PI) / 180;
    pts.push({ x: r2 * Math.cos(a), y: r2 * Math.sin(a) });
  }
  return pts;
}

function labelBoxInside(
  outline: Array<{ x: number; y: number }>,
  p: { x: number; y: number; size: number; lines: string[] },
) {
  const w = Math.max(...p.lines.map((l) => l.length)) * 0.6 * p.size;
  const h = p.lines.length * 1.2 * p.size;
  const corners = [
    { x: p.x - w / 2, y: p.y - h / 2 },
    { x: p.x + w / 2, y: p.y - h / 2 },
    { x: p.x + w / 2, y: p.y + h / 2 },
    { x: p.x - w / 2, y: p.y + h / 2 },
  ];
  return corners.every((c) => pointInPolygon(outline, c));
}

describe('placeZoneLabel', () => {
  it('đặt nhãn khu hình cung VÀO TRONG dải, không ở tâm hộp bao (nằm ngoài dải)', () => {
    // Dải mỏng, góc mở rộng — như khu A sát sân khấu của mặt bằng ARC tự sinh.
    const outline = arc(24, 27, 40, 140);
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => p.y);
    const bboxCentre = {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
    // Lỗi cũ: tâm hộp bao rơi ra ngoài dải cung.
    expect(pointInPolygon(outline, bboxCentre)).toBe(false);

    const placed = placeZoneLabel(outline, 'Khu A', 0.5, 3);
    expect(placed).not.toBeNull();
    expect(labelBoxInside(outline, placed!)).toBe(true);
  });

  it('khu chữ nhật: nhãn ở giữa, cỡ chữ chạm trần', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 20 },
      { x: 0, y: 20 },
    ];
    const placed = placeZoneLabel(rect, 'VIP', 0.5, 2)!;
    expect(placed.size).toBe(2);
    expect(placed.x).toBeCloseTo(20, 0);
    expect(Math.abs(placed.y - 10)).toBeLessThan(1.5);
  });

  it('cỡ chữ co theo khu: khu hẹp cho chữ nhỏ hơn khu rộng', () => {
    const wide = placeZoneLabel(arc(40, 50, 55, 125), 'Khu B', 0.1, 10)!;
    const thin = placeZoneLabel(arc(40, 42, 55, 125), 'Khu B', 0.1, 10)!;
    expect(thin.size).toBeLessThan(wide.size);
  });

  it('không vừa ở cỡ tối thiểu thì trả null thay vì in đè ra ngoài', () => {
    expect(placeZoneLabel(arc(24, 24.5, 80, 100), 'Khu A (gần sân khấu)', 1, 3)).toBeNull();
  });

  it('tên dài được ngắt hai dòng khi một dòng không vừa', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const placed = placeZoneLabel(square, 'Khán đài phía Tây', 1, 1.4)!;
    expect(placed.lines.length).toBe(2);
    expect(labelBoxInside(square, placed)).toBe(true);
  });

  it('đa giác suy biến trả null', () => {
    expect(placeZoneLabel([{ x: 0, y: 0 }, { x: 1, y: 1 }], 'X', 0.1, 1)).toBeNull();
  });
});

describe('shortZoneName', () => {
  it.each([
    ['Khu A (gần sân khấu)', 'A'],
    ['Khu B', 'B'],
    ['Tầng 2', '2'],
    ['Block B12', 'B12'],
    ['Zone VIP', 'VIP'],
  ])('%s → %s', (name, short) => {
    expect(shortZoneName(name)).toBe(short);
  });

  it('không bịa chữ viết tắt cho tên tuỳ ý', () => {
    expect(shortZoneName('Khán đài phía Tây')).toBeNull();
    expect(shortZoneName('Diamond')).toBeNull();
  });
});
