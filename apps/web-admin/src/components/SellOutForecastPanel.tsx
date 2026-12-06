'use client';

import type { AdminEventDetail } from '@nexaticket/ts-sdk';
import {
  Badge,
  Button,
  Input,
  Panel,
  Section,
  Select,
  eventCategoryLabel,
  formatDateTime,
  formatVnd,
} from '@nexaticket/ui';
import { useMutation } from '@tanstack/react-query';
import { TrendingUp } from 'lucide-react';
import { useState } from 'react';
import {
  FORECAST_BLOCKER_LABEL,
  VERDICT_LABEL,
  buildForecastRequest,
  forecastConfidence,
  forecastGenre,
  forecastVerdict,
  maxRevenueVnd,
  requestForecast,
  type ForecastResult,
} from '@/lib/sell-out-forecast';

/**
 * Dự báo mức độ bán hết vé của một suất diễn (thử nghiệm nghiên cứu).
 *
 * Giá, số hạng vé, ngày mở bán và ngày diễn lấy thẳng từ suất đang chọn; ban tổ chức chỉ nhập chi
 * phí C. Doanh thu tối đa V tự tính bằng giá × số chỗ nhưng sửa được, vì con số đúng để so với chi
 * phí là doanh thu ban tổ chức thực nhận sau phí và thuế.
 *
 * Kết quả là xác suất đạt ngưỡng C/V của tỷ lệ giá trị các hạng vé bán hết — không phải số vé bán.
 * Câu lưu ý ở cuối khối nói rõ điều này để không ai đọc nó như một lời hứa doanh thu.
 */
export function SellOutForecastPanel({ event }: { event: AdminEventDetail }) {
  const [sessionId, setSessionId] = useState(event.sessions[0]?.id ?? '');
  const session = event.sessions.find((item) => item.id === sessionId) ?? event.sessions[0];
  const suggestedRevenue = session ? maxRevenueVnd(session) : 0;

  const [cost, setCost] = useState('');
  const [revenue, setRevenue] = useState('');
  const forecast = useMutation({ mutationFn: requestForecast });

  if (!session) return null;

  const genre = forecastGenre(event.category);
  const costVnd = Number(cost);
  const revenueVnd = revenue.trim() === '' ? suggestedRevenue : Number(revenue);
  const built = buildForecastRequest(event, session, costVnd, revenueVnd);
  const blocker = 'blocker' in built ? FORECAST_BLOCKER_LABEL[built.blocker] : null;
  const inputsValid =
    cost.trim() !== '' && Number.isFinite(costVnd) && costVnd >= 0 && Number.isFinite(revenueVnd) && revenueVnd > 0;

  const run = () => {
    if ('request' in built && inputsValid) forecast.mutate(built.request);
  };
  const resetOn = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    forecast.reset();
  };

  return (
    <Section
      title="Dự báo bán hết vé"
      description="Thử nghiệm nghiên cứu: mô hình LightGBM học từ dữ liệu Ticketbox, ước lượng khả năng các hạng vé của suất này bán hết."
    >
      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">Thử nghiệm</Badge>
          {genre ? (
            <span className="text-sm text-muted">
              Thể loại {eventCategoryLabel(event.category)} nằm trong phạm vi mô hình đã học.
            </span>
          ) : (
            <span className="text-sm text-warn-text">
              Thể loại “{eventCategoryLabel(event.category)}” nằm ngoài phạm vi mô hình (chỉ học Ca
              nhạc, Sân khấu & Nghệ thuật, Thể thao) — kết quả chỉ để tham khảo.
            </span>
          )}
        </div>

        <form
          className="mt-4 grid gap-4 md:grid-cols-3"
          onSubmit={(formEvent) => {
            formEvent.preventDefault();
            run();
          }}
        >
          {event.sessions.length > 1 ? (
            <Select
              label="Suất diễn"
              value={session.id}
              onChange={(change) => resetOn(setSessionId)(change.target.value)}
              options={event.sessions.map((item) => ({
                value: item.id,
                label: formatDateTime(item.startsAt),
              }))}
            />
          ) : (
            <div>
              <p className="m-0 text-[13px] font-medium text-muted">Suất diễn</p>
              <p className="m-0 mt-2">{formatDateTime(session.startsAt)}</p>
            </div>
          )}
          <Input
            label="Tổng chi phí C (đồng)"
            type="number"
            min={0}
            step={1_000_000}
            required
            value={cost}
            onChange={(change) => resetOn(setCost)(change.target.value)}
            hint={
              cost.trim() !== '' && Number.isFinite(costVnd)
                ? formatVnd(costVnd)
                : 'Thuê địa điểm, sân khấu, cát-xê… của suất này.'
            }
          />
          <Input
            label="Doanh thu tối đa V (đồng)"
            type="number"
            min={1}
            step={1_000_000}
            value={revenue}
            placeholder={String(suggestedRevenue)}
            onChange={(change) => resetOn(setRevenue)(change.target.value)}
            hint={`Bỏ trống là dùng giá × số chỗ = ${formatVnd(suggestedRevenue)}. Nên trừ phí nền tảng và thuế.`}
          />
          <div className="md:col-span-3 flex flex-wrap items-center gap-3">
            <Button type="submit" loading={forecast.isPending} disabled={!!blocker || !inputsValid}>
              <TrendingUp size={16} aria-hidden="true" />
              Dự báo
            </Button>
            {blocker ? <span className="text-sm text-warn-text">{blocker}</span> : null}
            {forecast.isError ? (
              <span className="text-sm text-danger-text">{forecast.error.message}</span>
            ) : null}
          </div>
        </form>

        {forecast.data && forecast.variables ? (
          <ForecastView
            result={forecast.data}
            costVnd={forecast.variables.chi_phi}
            revenueVnd={forecast.variables.doanh_thu_toi_da}
          />
        ) : null}
      </Panel>
    </Section>
  );
}

const pct = (value: number) => `${Math.round(value * 100)}%`;
const VERDICT_TONE = { HIGH: 'success', MEDIUM: 'warn', LOW: 'danger' } as const;

const CONFIDENCE_COPY = {
  LOW: 'Độ chắc chắn thấp: các suất có đặc điểm giống suất này từng cho kết quả rất khác nhau, nên hãy xem đây là tham khảo, không phải cam kết.',
  MEDIUM: 'Độ chắc chắn trung bình: kết quả thực tế có thể lệch khá nhiều so với kịch bản thường gặp.',
  HIGH: 'Độ chắc chắn khá: các suất tương tự thường cho kết quả gần nhau.',
} as const;

/**
 * Kết quả viết cho ban tổ chức, không cho người làm mô hình.
 *
 * Thứ tự đọc: một câu kết luận → ba kịch bản → độ chắc chắn → (thu gọn) cách hiểu con số. Không
 * dùng chữ "phân vị", "trung vị" hay "C/V" ngoài phần giải thích: ba phân vị 10/50/90% được gọi là
 * kịch bản bi quan / thường gặp / lạc quan, ngưỡng C/V gọi là "mức cần bán để hòa vốn".
 */
function ForecastView({
  result,
  costVnd,
  revenueVnd,
}: {
  result: ForecastResult;
  costVnd: number;
  revenueVnd: number;
}) {
  const rank = result.xep_hang;
  const verdict = rank === null ? null : forecastVerdict(rank);
  const confidence = forecastConfidence(result.q10, result.q90);
  const impossible = costVnd > revenueVnd;

  return (
    <div className="mt-5 border-t border-border pt-4">
      {impossible ? (
        <p className="m-0">
          Chi phí <strong>{formatVnd(costVnd)}</strong> lớn hơn doanh thu tối đa{' '}
          <strong>{formatVnd(revenueVnd)}</strong>: kể cả bán hết vé cũng không hòa vốn.
        </p>
      ) : (
        <>
          {rank !== null && verdict ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[32px] leading-none font-bold tabular-nums">
                Cao hơn {pct(rank)}
              </span>
              <Badge tone={VERDICT_TONE[verdict]}>
                Khả năng đạt ngưỡng bán: {VERDICT_LABEL[verdict]}
              </Badge>
            </div>
          ) : null}
          <p className="m-0 mt-2">
            Với chi phí <strong>{formatVnd(costVnd)}</strong>, suất này cần bán được khoảng{' '}
            <strong>{pct(result.nguong)}</strong> giá trị vé để hòa vốn.
            {rank !== null ? (
              <>
                {' '}
                Ở cùng mức này, khả năng đạt của suất này cao hơn <strong>{pct(rank)}</strong> trong{' '}
                {result.so_tham_chieu} suất diễn đã diễn ra dùng làm tham chiếu.
              </>
            ) : null}
          </p>
          <p className="m-0 mt-1 text-[13px] text-muted">
            Xác suất ước tính chưa hiệu chỉnh: {pct(result.xac_suat_dat_nguong)}. Con số này thường
            cao hơn tỷ lệ thực tế, nên được dùng để xếp hạng, không đọc như một xác suất tuyệt đối.
          </p>
        </>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Scenario label="Bi quan" value={result.q10} note="1 trên 10 trường hợp thấp hơn mức này" />
        <Scenario label="Thường gặp" value={result.q50} note="Một nửa trường hợp cao hơn, một nửa thấp hơn" emphasis />
        <Scenario label="Lạc quan" value={result.q90} note="1 trên 10 trường hợp cao hơn mức này" />
      </div>

      <div
        className="relative mt-6 h-3 rounded-full bg-bg-subtle"
        role="img"
        aria-label={`Từ ${pct(result.q10)} (bi quan) đến ${pct(result.q90)} (lạc quan), thường gặp ${pct(result.q50)}, mức hòa vốn ${pct(result.nguong)}`}
      >
        <div
          className="absolute inset-y-0 rounded-full bg-primary/40"
          style={{ left: pct(result.q10), width: pct(result.q90 - result.q10) }}
        />
        <div
          className="absolute -top-1 h-5 w-1 rounded bg-primary"
          style={{ left: `calc(${pct(result.q50)} - 2px)` }}
        />
        <div
          className="absolute -top-2 h-7 w-0.5 bg-warn"
          style={{ left: `calc(${pct(result.nguong)} - 1px)` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[12px] text-muted">
        <span>0% — không hạng vé nào bán hết</span>
        <span>100% — bán hết mọi hạng</span>
      </div>
      <p className="m-0 mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        <span>
          <span className="me-1 inline-block h-2.5 w-4 rounded-full bg-primary/40 align-middle" />
          Từ bi quan đến lạc quan
        </span>
        <span>
          <span className="me-1 inline-block h-3 w-1 rounded bg-primary align-middle" />
          Thường gặp
        </span>
        <span>
          <span className="me-1 inline-block h-3 w-0.5 bg-warn align-middle" />
          Mức cần bán để hòa vốn
        </span>
      </p>

      <p className="m-0 mt-4 text-sm">{CONFIDENCE_COPY[confidence]}</p>

      {result.canh_bao.length > 0 ? (
        <ul className="m-0 mt-2 list-disc ps-5 text-sm text-warn-text">
          {result.canh_bao.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}

      <details className="mt-4 text-[13px] text-muted">
        <summary className="cursor-pointer font-medium">Cách đọc kết quả</summary>
        <ul className="m-0 mt-2 grid list-disc gap-1 ps-5">
          <li>
            Con số % trong ba kịch bản là <strong>tỷ lệ giá trị vé thuộc các hạng bán hết</strong>.
            Ví dụ 70% nghĩa là các hạng vé chiếm 70% tổng giá trị vé đã bán hết, các hạng còn lại
            chưa hết.
          </li>
          <li>
            Mức cần bán để hòa vốn = chi phí ÷ doanh thu tối đa. Mô hình ước tính khả năng tỷ lệ trên
            đạt mức này, nhưng khi kiểm tra trên các suất đã diễn, con số ước tính thường cao hơn tỷ lệ
            thực tế. Vì vậy kết quả chính là xếp hạng: so với các suất đã diễn ra trong tập kiểm tra, ở
            cùng mức cần bán; nhóm cao là một phần ba suất đứng đầu.
          </li>
          <li>
            Mô hình học từ các suất diễn trên Ticketbox, không biết số vé bán thật nên dùng trạng
            thái “hết vé” của từng hạng. Xem đây là xác suất hòa vốn khi chấp nhận rằng tỷ lệ giá trị
            vé bán hết gần với tỷ lệ doanh thu thực thu.
          </li>
          <li>
            Mô hình chưa có sức chứa địa điểm và số vé bán những ngày đầu, nên khoảng từ bi quan đến
            lạc quan còn rộng.
          </li>
        </ul>
      </details>
    </div>
  );
}

function Scenario({
  label,
  value,
  note,
  emphasis = false,
}: {
  label: string;
  value: number;
  note: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-nt border p-3 ${emphasis ? 'border-primary' : 'border-border'}`}
    >
      <p className="m-0 text-[13px] font-medium text-muted">{label}</p>
      <p className="m-0 mt-1 text-[24px] leading-tight font-bold tabular-nums">{pct(value)}</p>
      <p className="m-0 mt-1 text-[12px] text-muted">{note}</p>
    </div>
  );
}
