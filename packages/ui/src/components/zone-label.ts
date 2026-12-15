/**
 * Đặt nhãn tên khu VÀO TRONG đường bao thật của khu.
 *
 * <h3>Vì sao không lấy tâm hộp bao</h3>
 *
 * Bản trước đặt chữ ở tâm hộp chữ nhật bao quanh khu. Với khu chữ nhật thì đúng, nhưng phần lớn
 * khán phòng là khu hình cung (ARC): tâm hộp bao của một dải cung nằm ở phía lõm, sát hoặc ngoài
 * mép trong của dải — chữ đè lên viền và lên khu bên cạnh. Cỡ chữ cũng tính theo chiều cao hộp bao,
 * mà hộp bao của dải cung cao gấp mấy lần độ dày thật của dải.
 *
 * <h3>Cách làm</h3>
 *
 * Quét các đường ngang qua khu. Mỗi đường cắt đường bao thành các đoạn nằm trong khu; tâm mỗi đoạn
 * là một chỗ đặt ứng viên. Ở mỗi ứng viên, tìm (chia đôi) cỡ chữ lớn nhất mà khung chữ, cộng một
 * lề, vẫn nằm trọn trong đa giác — mọi góc ở trong và không cạnh nào của đường bao cắt qua khung.
 * Lấy ứng viên cho cỡ chữ lớn nhất; hoà thì lấy chỗ gần trọng tâm khu hơn để nhãn không dạt về mép.
 *
 * Tên dài thì thử thêm bản ngắt hai dòng. Không chỗ nào vừa ở cỡ tối thiểu thì trả `null`: thà
 * không in chữ (tên vẫn có ở tooltip, ở bảng giá và cho trình đọc màn hình) còn hơn in chữ đè lên
 * khu khác.
 *
 * Thuần hình học, không đụng DOM — chạy được trong test và tính lại rẻ khi khung nhìn đổi.
 */

export interface Point {
  x: number;
  y: number;
}

export interface LabelPlacement {
  x: number;
  /** Toạ độ y của tâm khối chữ (cả các dòng). */
  y: number;
  /** Cỡ chữ, đơn vị mặt bằng. */
  size: number;
  lines: string[];
}

/** Bề rộng trung bình một ký tự, theo cỡ chữ — đo trên Inter đậm vừa, có dấu tiếng Việt. */
const CHAR_WIDTH = 0.6;
/** Khoảng cách dòng, theo cỡ chữ. */
export const LINE_HEIGHT = 1.2;
/** Lề quanh khung chữ, theo cỡ chữ: chữ không được chạm viền khu. */
const MARGIN = 0.2;
/** Số đường quét ngang. 48 đủ để dải cung mỏng vẫn có vài đường đi qua. */
const SCANLINES = 48;

export function placeZoneLabel(
  outline: ReadonlyArray<Point>,
  text: string,
  minSize: number,
  maxSize: number,
  extraLines: ReadonlyArray<string> = [],
): LabelPlacement | null {
  if (outline.length < 3 || !(maxSize > 0) || minSize > maxSize) return null;

  const variants = lineVariants(text).map((lines) => [...lines, ...extraLines]);
  const centroid = polygonCentroid(outline);
  let best: (LabelPlacement & { distance: number }) | null = null;

  for (const lines of variants) {
    const widthFactor = Math.max(...lines.map((line) => line.length), 2) * CHAR_WIDTH;
    const heightFactor = lines.length * LINE_HEIGHT;

    for (const candidate of candidates(outline)) {
      const size = largestFit(outline, candidate, widthFactor, heightFactor, minSize, maxSize);
      if (size === null) continue;
      const distance = Math.hypot(candidate.x - centroid.x, candidate.y - centroid.y);
      // Cỡ chữ là tiêu chí chính; chênh dưới 3% coi như bằng nhau và chọn chỗ gần trọng tâm hơn.
      // Một dòng thắng hai dòng khi cỡ chữ ngang nhau — đọc liền mạch hơn.
      if (
        !best ||
        size > best.size * 1.03 ||
        (size >= best.size * 0.97 &&
          (lines.length < best.lines.length ||
            (lines.length === best.lines.length && distance < best.distance)))
      ) {
        best = { x: candidate.x, y: candidate.y, size, lines, distance };
      }
    }
  }

  if (!best) return null;
  return { x: best.x, y: best.y, size: best.size, lines: best.lines };
}

/** Cách xếp dòng thử lần lượt: nguyên một dòng, rồi ngắt đôi ở khoảng trắng gần giữa nhất. */
function lineVariants(text: string): string[][] {
  const trimmed = text.trim();
  const variants: string[][] = [[trimmed]];
  const words = trimmed.split(/\s+/);
  if (words.length >= 2) {
    let bestSplit = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
    variants.push([words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')]);
  }
  return variants;
}

/** Tâm các đoạn nằm trong khu, trên các đường quét ngang. */
function candidates(outline: ReadonlyArray<Point>): Point[] {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of outline) {
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const out: Point[] = [];
  for (let i = 1; i < SCANLINES; i++) {
    const y = minY + ((maxY - minY) * i) / SCANLINES;
    const xs: number[] = [];
    for (let j = 0; j < outline.length; j++) {
      const a = outline[j]!;
      const b = outline[(j + 1) % outline.length]!;
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      out.push({ x: (xs[k]! + xs[k + 1]!) / 2, y });
    }
  }
  return out;
}

function largestFit(
  outline: ReadonlyArray<Point>,
  at: Point,
  widthFactor: number,
  heightFactor: number,
  minSize: number,
  maxSize: number,
): number | null {
  const fits = (size: number) => {
    const halfW = (widthFactor * size) / 2 + MARGIN * size;
    const halfH = (heightFactor * size) / 2 + MARGIN * size;
    return rectInside(outline, at.x - halfW, at.y - halfH, at.x + halfW, at.y + halfH);
  };
  if (!fits(minSize)) return null;
  if (fits(maxSize)) return maxSize;
  let lo = minSize;
  let hi = maxSize;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Khung chữ nhật nằm trọn trong đa giác: bốn góc ở trong, không cạnh nào cắt qua khung. */
function rectInside(
  outline: ReadonlyArray<Point>,
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  const corners: Point[] = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  if (!corners.every((corner) => pointInPolygon(outline, corner))) return false;
  for (let j = 0; j < outline.length; j++) {
    const a = outline[j]!;
    const b = outline[(j + 1) % outline.length]!;
    // Một đỉnh đường bao lọt vào khung là có phần ngoài khu chen vào giữa chữ.
    if (a.x > left && a.x < right && a.y > top && a.y < bottom) return false;
    for (let k = 0; k < 4; k++) {
      if (segmentsCross(a, b, corners[k]!, corners[(k + 1) % 4]!)) return false;
    }
  }
  return true;
}

export function pointInPolygon(outline: ReadonlyArray<Point>, p: Point): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!;
    const b = outline[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function segmentsCross(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
  const d1 = cross(q1, q2, p1);
  const d2 = cross(q1, q2, p2);
  const d3 = cross(p1, p2, q1);
  const d4 = cross(p1, p2, q2);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** Trọng tâm diện tích; đa giác suy biến thì rơi về trung bình các đỉnh. */
export function polygonCentroid(outline: ReadonlyArray<Point>): Point {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!;
    const b = outline[(i + 1) % outline.length]!;
    const f = a.x * b.y - b.x * a.y;
    area += f;
    cx += (a.x + b.x) * f;
    cy += (a.y + b.y) * f;
  }
  if (Math.abs(area) < 1e-9) {
    const n = outline.length || 1;
    return {
      x: outline.reduce((s, p) => s + p.x, 0) / n,
      y: outline.reduce((s, p) => s + p.y, 0) / n,
    };
  }
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

/**
 * Tên rút gọn cho khu quá hẹp để in tên đầy đủ: "Khu A (gần sân khấu)" → "A", "Tầng 2" → "2",
 * "Block B12" → "B12". Bỏ phần trong ngoặc, rồi nếu tên có dạng <loại khu> <mã ngắn> thì lấy mã.
 * Không khớp quy tắc thì trả `null` — không tự bịa chữ viết tắt cho một tên tuỳ ý.
 */
export function shortZoneName(name: string): string | null {
  const base = name.replace(/\(.*?\)/g, '').trim();
  const match =
    /^(?:khu(?: vực)?|zone|hạng|tầng|block|lô|cửa|gate|sector|section)\s+(\S{1,4})$/iu.exec(base);
  if (match?.[1]) return match[1];
  return base.length > 0 && base.length <= 4 && base !== name ? base : null;
}
