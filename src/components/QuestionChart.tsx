import type { ChartPanel, QuestionChart as QuestionChartData } from '../types';

const DEFAULT_COLORS = ['#1B4332', '#D62828', '#2A9D8F', '#E76F51', '#6B7280', '#B08968'];

function PanelTitle({ title }: { title: string }) {
  return <p className="mb-2 text-[13px] font-bold text-ink">{title}</p>;
}

function BarPanel({ panel }: { panel: Extract<ChartPanel, { kind: 'bar' }> }) {
  const max = panel.max ?? Math.max(...panel.items.map((i) => i.value), 1);
  return (
    <div>
      <PanelTitle title={panel.title} />
      <div className="flex flex-col gap-1.5">
        {panel.items.map((item, i) => (
          <div key={`${item.label}-${i}`} className="flex items-center gap-2 text-[12px]">
            <span className="w-24 shrink-0 truncate text-right font-semibold text-sub" title={item.label}>
              {item.label}
            </span>
            <div className="h-4 flex-1 overflow-hidden rounded-sm bg-paper">
              <div
                className="h-full rounded-sm"
                style={{
                  width: `${Math.max(1.5, (item.value / max) * 100)}%`,
                  backgroundColor: item.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length],
                }}
              />
            </div>
            <span className="w-16 shrink-0 font-mono text-[11px] text-ink">
              {item.valueLabel ?? `${item.value}${panel.unit ?? ''}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StackedPanel({ panel }: { panel: Extract<ChartPanel, { kind: 'stacked' }> }) {
  return (
    <div>
      <PanelTitle title={panel.title} />
      <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-sub">
        {panel.segments.map((seg) => (
          <span key={seg.label} className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: seg.color }} />
            {seg.label}
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {panel.rows.map((row) => {
          const total = row.values.reduce((a, b) => a + b, 0) || 1;
          return (
            <div key={row.label} className="flex items-center gap-2 text-[12px]">
              <span className="w-20 shrink-0 truncate text-right font-semibold text-sub" title={row.label}>
                {row.label}
              </span>
              <div className="flex h-5 flex-1 overflow-hidden rounded-sm bg-paper">
                {row.values.map((value, i) =>
                  value > 0 ? (
                    <div
                      key={i}
                      className="flex items-center justify-center overflow-hidden font-mono text-[10px] font-bold text-white"
                      style={{
                        width: `${(value / total) * 100}%`,
                        backgroundColor: panel.segments[i]?.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length],
                      }}
                      title={`${panel.segments[i]?.label ?? ''} ${value}`}
                    >
                      {value >= 9 ? value : ''}
                    </div>
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LinePanel({ panel }: { panel: Extract<ChartPanel, { kind: 'line' }> }) {
  const width = 320;
  const height = 150;
  const padL = 34;
  const padR = 8;
  const padT = 10;
  const padB = 22;
  const allValues = panel.series.flatMap((s) => s.values);
  const max = panel.max ?? Math.max(...allValues);
  const min = panel.min ?? Math.min(0, ...allValues);
  const x = (i: number) =>
    padL + (i / Math.max(1, panel.xLabels.length - 1)) * (width - padL - padR);
  const y = (v: number) =>
    padT + (1 - (v - min) / Math.max(1, max - min)) * (height - padT - padB);
  return (
    <div>
      <PanelTitle title={panel.title} />
      <div className="mb-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-sub">
        {panel.series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1">
            <span className="inline-block h-1 w-4 rounded" style={{ backgroundColor: s.color }} />
            {s.label}
          </span>
        ))}
        {panel.yUnit && <span className="font-mono">{panel.yUnit}</span>}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={panel.title}>
        {[0, 0.5, 1].map((f) => {
          const value = min + (max - min) * f;
          return (
            <g key={f}>
              <line x1={padL} x2={width - padR} y1={y(value)} y2={y(value)} stroke="#D6D0C4" strokeWidth="1" />
              <text x={padL - 4} y={y(value) + 3} textAnchor="end" fontSize="9" fill="#6B7280" fontFamily="monospace">
                {Math.round(value)}
              </text>
            </g>
          );
        })}
        {panel.series.map((s) => (
          <g key={s.label}>
            <polyline
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
              fill="none"
              stroke={s.color}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {s.values.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r="3" fill={s.color} />
            ))}
          </g>
        ))}
        {panel.xLabels.map((label, i) => (
          <text key={`${label}-${i}`} x={x(i)} y={height - 6} textAnchor="middle" fontSize="9" fill="#6B7280">
            {label}
          </text>
        ))}
      </svg>
    </div>
  );
}

function ScatterPanel({ panel }: { panel: Extract<ChartPanel, { kind: 'scatter' }> }) {
  const width = 320;
  const height = 170;
  const padL = 38;
  const padR = 12;
  const padT = 12;
  const padB = 30;
  const x = (v: number) => padL + (v / panel.xMax) * (width - padL - padR);
  const y = (v: number) => padT + (1 - v / panel.yMax) * (height - padT - padB);
  return (
    <div>
      <PanelTitle title={panel.title} />
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={panel.title}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={padL} x2={width - padR} y1={y(panel.yMax * f)} y2={y(panel.yMax * f)} stroke="#D6D0C4" />
            <text x={padL - 4} y={y(panel.yMax * f) + 3} textAnchor="end" fontSize="9" fill="#6B7280" fontFamily="monospace">
              {Math.round(panel.yMax * f)}
            </text>
            <text x={x(panel.xMax * f)} y={height - 16} textAnchor="middle" fontSize="9" fill="#6B7280" fontFamily="monospace">
              {Math.round(panel.xMax * f)}
            </text>
          </g>
        ))}
        <line x1={padL} x2={padL} y1={padT} y2={height - padB} stroke="#9CA3AF" />
        <line x1={padL} x2={width - padR} y1={height - padB} y2={height - padB} stroke="#9CA3AF" />
        {panel.points.map((point, i) => (
          <g key={`${point.label}-${i}`}>
            <circle cx={x(point.x)} cy={y(point.y)} r="6" fill={point.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length]} opacity="0.88" />
            <text x={x(point.x)} y={y(point.y) + 3} textAnchor="middle" fontSize="8" fontWeight="bold" fill="#fff">
              {point.label}
            </text>
          </g>
        ))}
        <text x={(padL + width - padR) / 2} y={height - 3} textAnchor="middle" fontSize="10" fill="#374151">
          {panel.xLabel}
        </text>
        <text x={10} y={height / 2} textAnchor="middle" fontSize="10" fill="#374151" transform={`rotate(-90 10 ${height / 2})`}>
          {panel.yLabel}
        </text>
      </svg>
    </div>
  );
}

function TablePanel({ panel }: { panel: Extract<ChartPanel, { kind: 'table' }> }) {
  return (
    <div>
      <PanelTitle title={panel.title} />
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr>
              {panel.columns.map((col) => (
                <th key={col} className="border border-cardline bg-paper px-2 py-1 text-left font-bold text-ink">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className={`border border-cardline px-2 py-1 ${j === 0 ? 'font-bold text-ink' : 'text-sub'}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CalendarPanel({ panel }: { panel: Extract<ChartPanel, { kind: 'calendar' }> }) {
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const inRange = (month: number, range: [number, number]) => {
    const [start, end] = range;
    if (end <= 12) return month >= start && month <= end;
    return month >= start || month <= end - 12;
  };
  return (
    <div>
      <PanelTitle title={panel.title} />
      <div className="mb-2 flex flex-wrap gap-x-3 text-[11px] text-sub">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-4 rounded-sm bg-[#9CA3AF]" /> 収穫期
        </span>
        <span>△ 冬小麦の播種期</span>
        <span>○ 春小麦の播種期</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center text-[11px]">
          <thead>
            <tr>
              <th className="border border-cardline bg-paper px-1 py-1" />
              {months.map((m) => (
                <th key={m} className="border border-cardline bg-paper px-1 py-1 font-mono font-semibold text-sub">
                  {m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((row) => (
              <tr key={row.label}>
                <td className="whitespace-nowrap border border-cardline px-1 py-1 font-bold text-ink">{row.label}</td>
                {months.map((m) => (
                  <td
                    key={m}
                    className="border border-cardline px-0 py-1"
                    style={{ backgroundColor: inRange(m, row.harvest) ? '#9CA3AF' : undefined }}
                  >
                    {inRange(m, row.sow) ? row.sowLabel : ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FlowPanel({ panel }: { panel: Extract<ChartPanel, { kind: 'flow' }> }) {
  return (
    <div>
      <PanelTitle title={panel.title} />
      <div className="flex flex-col gap-1.5">
        {panel.flows.map((flow, i) => (
          <div key={i} className="flex items-center gap-2 text-[12px]">
            <span className="min-w-0 flex-1 truncate text-right font-semibold text-ink" title={flow.from}>
              {flow.from}
            </span>
            <span className="flex w-24 shrink-0 items-center" aria-hidden="true">
              <span
                className="block flex-1 rounded bg-[#2A9D8F]"
                style={{ height: `${2 + (flow.width ?? 1) * 2}px` }}
              />
              <span className="text-[#2A9D8F]">▶</span>
            </span>
            <span className="min-w-0 flex-1 truncate font-semibold text-ink" title={flow.to}>
              {flow.to}
              {flow.label && <span className="ml-1 font-mono text-[11px] font-normal text-sub">{flow.label}</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function GroupsPanel({ panel }: { panel: Extract<ChartPanel, { kind: 'groups' }> }) {
  return (
    <div>
      <PanelTitle title={panel.title} />
      <div className="flex flex-col gap-2">
        {panel.groups.map((group) => (
          <div key={group.label} className="flex items-start gap-2 text-[12px]">
            <span className="w-20 shrink-0 rounded border border-cardline bg-paper px-1.5 py-1 text-center font-bold text-ink">
              {group.label}
            </span>
            <span className="flex flex-wrap gap-1">
              {group.places.map((place) => (
                <span key={place} className="rounded-full border border-cardline px-2 py-0.5 text-sub">
                  {place}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Panel({ panel }: { panel: ChartPanel }) {
  switch (panel.kind) {
    case 'bar':
      return <BarPanel panel={panel} />;
    case 'stacked':
      return <StackedPanel panel={panel} />;
    case 'line':
      return <LinePanel panel={panel} />;
    case 'scatter':
      return <ScatterPanel panel={panel} />;
    case 'table':
      return <TablePanel panel={panel} />;
    case 'calendar':
      return <CalendarPanel panel={panel} />;
    case 'flow':
      return <FlowPanel panel={panel} />;
    case 'groups':
      return <GroupsPanel panel={panel} />;
  }
}

export default function QuestionChart({ chart }: { chart?: QuestionChartData }) {
  if (!chart || chart.panels.length === 0) return null;
  return (
    <figure className="mt-3 rounded-card border border-cardline bg-white p-3">
      {chart.title && <figcaption className="mb-2 text-sm font-bold text-ink">{chart.title}</figcaption>}
      <div className="flex flex-col gap-4">
        {chart.panels.map((panel, i) => (
          <Panel key={`${panel.title}-${i}`} panel={panel} />
        ))}
      </div>
      {chart.note && <p className="mt-2 text-[11px] leading-relaxed text-sub">{chart.note}</p>}
    </figure>
  );
}
