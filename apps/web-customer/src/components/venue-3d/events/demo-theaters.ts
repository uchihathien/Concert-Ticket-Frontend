/**
 * Các show demo ở "Nhà hát mô phỏng" — sự kiện thử nghiệm của hệ thống, không có sơ đồ của ban tổ
 * chức. Mô hình là một nhà hát hộp đen điển hình, đủ để khách hình dung khu ghế, khu đứng và góc
 * nhìn tới sân khấu:
 * - sân khấu khung tên phía trước;
 * - khu đứng (DUNG) sát sân khấu, mặt phẳng;
 * - khu ghế dốc lên phía sau: hoặc một khối GHẾ, hoặc VIP phía trước rồi GHẾ THƯỜNG phía sau.
 * Mọi khối ghế cùng một mặt nghiêng nên VIP và GHẾ THƯỜNG nối liền không có bậc.
 */

import type { VenueEvent3D } from '../types';
import { blocksToModel, rect, rise, type PlanBlock } from './plan-helpers';

const RAKE = rise([0, 8], [0, 1], 0.18);

const COLORS: Record<string, string> = {
  VIP: '#e5303a',
  THUONG: '#2a6fd6',
  GHE: '#2a6fd6',
  DUNG: '#f0a33a',
};

type Layout = 'ghe' | 'ghe-dung' | 'vip-thuong-dung';

const LAYOUTS: Record<Layout, PlanBlock[]> = {
  ghe: [
    { code: 'GHE', name: 'Ghế ngồi', kind: 'SEATED', polygon: rect(-11, 11, 8, 24), slope: RAKE },
  ],
  'ghe-dung': [
    { code: 'DUNG', name: 'Khu đứng', kind: 'STANDING', polygon: rect(-9, 9, 1.5, 7) },
    { code: 'GHE', name: 'Ghế ngồi', kind: 'SEATED', polygon: rect(-11, 11, 8, 24), slope: RAKE },
  ],
  'vip-thuong-dung': [
    { code: 'DUNG', name: 'Khu đứng', kind: 'STANDING', polygon: rect(-9, 9, 1.5, 7) },
    { code: 'VIP', name: 'VIP', kind: 'SEATED', polygon: rect(-10, 10, 8, 14.5), slope: RAKE },
    {
      code: 'THUONG',
      name: 'Ghế thường',
      kind: 'SEATED',
      polygon: rect(-12, 12, 15, 26),
      slope: RAKE,
    },
  ],
};

function demoTheater(id: string, title: string, city: string, layout: Layout): VenueEvent3D {
  const { zones, categories } = blocksToModel(LAYOUTS[layout], (code) => COLORS[code] ?? '#8089a8');
  return {
    id,
    title,
    subtitle: `Nhà hát mô phỏng · ${city}`,
    venueName: `Nhà hát mô phỏng ${city}`,
    kind: 'livehouse-theater',
    bowl: { halfWidth: 14, halfLength: 28, exponent: 8 },
    tiers: {},
    stage: {
      focus: [0, 2, -4],
      platforms: [{ polygon: rect(-10, 10, -10, 0), height: 1.2 }],
      screens: [{ center: [0, 6, -10.2], size: [12, 5] }],
      rig: { center: [0, -5], size: [20, 10], height: 9 },
    },
    obstructions: [],
    categories,
    zones,
    overview: { target: [0, 1, 8], distance: 60, polarDeg: 50 },
  };
}

/** Slug của các sự kiện demo trong catalog → cách xếp khu tương ứng với tồn kho của chúng. */
export const demoTheaters: VenueEvent3D[] = [
  demoTheater(
    'demo-chong-dat-trung-mot-ghe',
    '[DEMO] Thử nghiệm chống đặt trùng',
    'Hồ Chí Minh',
    'ghe',
  ),
  demoTheater('demo-dem-nhac-het-ve', '[DEMO] Đêm nhạc Cuối năm', 'Hồ Chí Minh', 'ghe'),
  demoTheater('demo-show-gan-het-ve', '[DEMO] Live show Gần Tết', 'Hà Nội', 'ghe-dung'),
  demoTheater(
    'demo-hoa-nhac-giang-sinh-som',
    '[DEMO] Hoà nhạc Giáng sinh sớm',
    'Hà Nội',
    'vip-thuong-dung',
  ),
  demoTheater(
    'demo-lien-hoan-ban-nhac-tre',
    '[DEMO] Liên hoan Ban nhạc Trẻ',
    'Đà Nẵng',
    'vip-thuong-dung',
  ),
  demoTheater(
    'demo-acoustic-night-sai-gon',
    '[DEMO] Acoustic Night Sài Gòn',
    'Hồ Chí Minh',
    'vip-thuong-dung',
  ),
  demoTheater(
    'demo-dem-nhac-mua-thu-ha-noi',
    '[DEMO] Đêm nhạc Mùa thu Hà Nội',
    'Hà Nội',
    'vip-thuong-dung',
  ),
];
