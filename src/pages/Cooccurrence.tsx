import { useMemo, useState } from 'react';
import * as d3 from 'd3';
import type { PageProps } from '../App';
import { prettyFinding } from '../lib/data';
import {
  combinations, conditionalGiven, expectedCount, filterImages, vennCounts,
  type Combination, type GivenResult, type VennResult, type VennUnit,
} from '../lib/compute';
import { TOP5 } from '../lib/filters';
import { FilterPanel } from '../components/FilterPanel';
import { Card, Empty, fmt, Note, pct, Segmented, useTooltip, useWidth } from '../components/chart';
import { findingColor } from '../theme';

type Sort = 'size' | 'degree';
type TopN = '15' | '30' | 'all';

export function CooccurrencePage({ ds, filters, setFilters }: PageProps) {
  const idx = useMemo(() => filterImages(ds, filters), [ds, filters]);
  const [unit, setUnit] = useState<VennUnit>('images');
  const [sort, setSort] = useState<Sort>('size');
  const [topN, setTopN] = useState<TopN>('15');
  // pinned column stored by finding names so it survives changes to the selection order
  const [pinnedSet, setPinnedSet] = useState<string[] | null>(null);
  const [focusSet, setFocusSet] = useState<string | null>(null);
  const sel = filters.findings;
  const v = useMemo(() => vennCounts(ds, idx, sel, unit), [ds, idx, sel, unit]);
  const combos = useMemo(() => combinations(v), [v]);
  const unitWord = unit === 'images' ? 'images' : 'patients';
  const withAny = v.denominator - v.none;
  const countOf = (m: number) => v.regions.get(m) ?? 0;

  // rows (sets) ordered by size, largest on top
  const rowOrder = useMemo(() => d3.range(sel.length).sort((a, b) => v.totals[b] - v.totals[a] || a - b), [sel, v]);

  const shown = useMemo(() => {
    const limit = topN === 'all' ? Infinity : +topN;
    const top = combos.slice(0, limit);
    if (sort === 'degree') top.sort((a, b) => a.degree - b.degree || b.count - a.count);
    return top;
  }, [combos, topN, sort]);
  const hiddenCount = combos.length - shown.length;
  const hiddenUnits = d3.sum(combos.slice(shown.length), (c) => c.count);

  const pinnedMask = pinnedSet && pinnedSet.every((f) => sel.includes(f)) ? pinnedSet.reduce((a, f) => a | (1 << sel.indexOf(f)), 0) : null;
  const pinnedValid = pinnedMask !== null && countOf(pinnedMask) > 0 ? pinnedMask : null;
  const focus = focusSet && sel.includes(focusSet) ? focusSet : sel.length ? sel[rowOrder[0]] : null;
  // conditional panel: the pinned column's findings, else the clicked finding name
  const given = useMemo(
    () => (pinnedValid !== null ? sel.filter((_, i) => pinnedValid & (1 << i)) : focus ? [focus] : []),
    [pinnedValid, sel, focus],
  );
  const cond = useMemo(() => (given.length ? conditionalGiven(ds, idx, given, unit) : null), [ds, idx, given, unit]);

  const namesOf = (m: number) => sel.filter((_, i) => m & (1 << i));
  const comboName = (m: number) => {
    const inn = namesOf(m).map(prettyFinding);
    return inn.length === 1 ? `${inn[0]} only` : inn.join(' + ');
  };
  const pin = (m: number) => setPinnedSet(pinnedValid === m ? null : namesOf(m));

  let body;
  if (sel.length === 0) {
    body = (
      <Empty title="Select findings to compare">
        Check findings in the filter panel, or start from a suggestion:
        <span className="chip-row">
          <button type="button" className="chip" onClick={() => setFilters({ ...filters, findings: TOP5 })}>5 most common</button>
          <button type="button" className="chip" onClick={() => setFilters({ ...filters, findings: [...ds.findings] })}>All 14 findings</button>
          <button type="button" className="chip" onClick={() => setFilters({ ...filters, findings: ['Cardiomegaly', 'Effusion', 'Edema'] })}>
            Cardiomegaly · Effusion · Edema
          </button>
        </span>
      </Empty>
    );
  } else if (v.denominator === 0) {
    body = <Empty title="No images match the current filters">Widen the age range or reset gender/view filters.</Empty>;
  } else if (combos.length === 0) {
    body = (
      <Empty title={`No filtered ${unitWord} carry any selected finding`}>
        All {fmt(v.denominator)} filtered {unitWord} have none of: {sel.map(prettyFinding).join(', ')}.
      </Empty>
    );
  } else {
    body = (
      <>
        <UpSet
          sel={sel}
          findings={ds.findings}
          v={v}
          shown={shown}
          rowOrder={rowOrder}
          unitWord={unitWord}
          pinned={pinnedValid}
          onPin={pin}
          focus={pinnedValid === null ? focus : null}
          onFocusSet={(f) => { setPinnedSet(null); setFocusSet(f); }}
          comboName={comboName}
        />
        {topN !== '15' && <p className="hint small-only">Scroll the plot sideways to see all columns.</p>}
        <p className="caption upset-caption">
          <span className="exp-key" aria-hidden /> = count expected if the selected findings occurred independently of each other (each at its
          overall rate); a bar well above its mark means the findings cluster. Showing <b>{shown.length}</b> of {fmt(combos.length)}{' '}
          non-empty combinations{hiddenCount > 0 && <> ({fmt(hiddenCount)} smaller ones hidden, covering {fmt(hiddenUnits)} {unitWord})</>}.{' '}
          <span data-testid="none-count">{fmt(v.none)}</span> filtered {unitWord} ({pct(v.none / v.denominator)}) have <i>none</i> of the selected
          findings and are not drawn.
        </p>
        {cond && (
          <Conditional
            cond={cond}
            findings={ds.findings}
            sel={sel}
            unitWord={unitWord}
            pinned={pinnedValid !== null}
            exactCount={pinnedValid !== null ? v.regions.get(pinnedValid) ?? 0 : null}
            onFocus={(f) => { setPinnedSet(null); setFocusSet(f); }}
            onClear={() => setPinnedSet(null)}
          />
        )}
      </>
    );
  }

  return (
    <div className="page with-filters">
      <FilterPanel ds={ds} filters={filters} setFilters={setFilters} idx={idx} findingsHint="Each checked finding becomes a row of the UpSet matrix." />
      <div className="page-body">
        <div className="page-head">
          <div>
            <h2>Finding co-occurrence</h2>
            <p className="lede">
              Which findings appear together? Each column of the UpSet plot is one <b>exact combination</b> of the selected findings; the bar above it counts the {unitWord} with exactly that combination. Bars on the left give each finding’s
              total. Click a column or a finding name to see how often every other finding occurs alongside it.
            </p>
          </div>
        </div>
        <Card
          title="Exact combinations of the selected findings (UpSet plot)"
          subtitle={
            <>
              Unit: <b>{unitWord}</b>
              {unit === 'patients' && ' — a patient carries a finding if any of their filtered images does; their combination is the union over those images'}.
              Denominator: {fmt(v.denominator)} filtered {unitWord}
              {sel.length > 0 && v.denominator > 0 && <>; {fmt(withAny)} ({pct(withAny / v.denominator)}) have ≥1 selected finding</>}.{' '}
              Columns are mutually exclusive; findings that are not selected are ignored.
            </>
          }
          actions={
            <>
              <Segmented<VennUnit>
                label="Count"
                value={unit}
                onChange={setUnit}
                options={[{ value: 'images', label: 'Images' }, { value: 'patients', label: 'Patients' }]}
              />
              <Segmented<TopN> label="Show" value={topN} onChange={setTopN} options={[{ value: '15', label: 'Top 15' }, { value: '30', label: 'Top 30' }, { value: 'all', label: 'All' }]} />
              <Segmented<Sort> label="Order" value={sort} onChange={setSort} options={[{ value: 'size', label: 'Size' }, { value: 'degree', label: '# findings' }]} />
            </>
          }
        >
          {body}
        </Card>
        <Note>
          <>
              Columns are <b>exclusive</b>: an image with Effusion + Infiltration counts only in the “Effusion + Infiltration” column, not in “Effusion only”, and
              an image with Effusion + Infiltration + Mass counts in neither. Adding or removing a selected finding therefore changes the columns. A
              finding’s total (left bars) equals the sum of every column whose dot for that finding is filled.
          </>
        </Note>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ UpSet chart
function UpSet({
  sel, findings, v, shown, rowOrder, unitWord, pinned, onPin, focus, onFocusSet, comboName,
}: {
  sel: string[];
  findings: readonly string[];
  v: VennResult;
  shown: Combination[];
  rowOrder: number[];
  unitWord: string;
  pinned: number | null;
  onPin: (m: number) => void;
  focus: string | null;
  onFocusSet: (f: string) => void;
  comboName: (m: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tip = useTooltip();
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const [hoverRow, setHoverRow] = useState<number | null>(null);
  const narrow = width < 560;
  const labelW = narrow ? 88 : 128;
  const setW = narrow ? 46 : 120;
  const left = labelW + setW + 8;
  const right = narrow ? 4 : 12;
  const rowH = narrow ? 20 : 24;
  const barsH = narrow ? 150 : 200;
  const avail = Math.max(100, width - left - right);
  const colW = Math.max(narrow ? 12 : 16, Math.min(56, avail / Math.max(1, shown.length)));
  const rotateLabels = colW < 30;
  const top = rotateLabels ? 62 : 36;
  const plotW = colW * shown.length;
  const svgW = left + plotW + right;
  const matrixTop = top + barsH + 12;
  const svgH = matrixTop + rowH * sel.length + 34;
  const exp = shown.map((c) => expectedCount(v, c.mask));
  const maxCount = Math.max(d3.max(shown, (c) => c.count) ?? 1, d3.max(exp) ?? 0);
  const what = 'with exactly this combination';
  const y = d3.scaleLinear().domain([0, maxCount]).range([barsH, 0]).nice();
  const setX = d3.scaleLinear().domain([0, d3.max(v.totals) || 1]).range([0, setW - (narrow ? 4 : 44)]);
  const dotR = Math.min(colW * 0.3, rowH * 0.3, 6.5);
  const active = hoverCol ?? pinned;
  const rowY = (s: number) => matrixTop + rowOrder.indexOf(s) * rowH + rowH / 2;
  const fmtShort = (n: number) => (n >= 10000 ? d3.format('.3~s')(n) : fmt(n));

  const comboTip = (c: Combination, e: number) => (
    <>
      <b>{comboName(c.mask)}</b>
      <div>{fmt(c.count)} {unitWord} {what}</div>
      <div>{pct(c.count / v.denominator, 2)} of all {fmt(v.denominator)} filtered {unitWord}</div>
      <div>
        Expected if independent: {e >= 10 ? fmt(Math.round(e)) : e.toFixed(1)}
        {e > 0 && <> · observed is <b>{ratioText(c.count / e)}</b></>}
      </div>
      {c.degree > 1 && <div className="muted">{c.degree} selected findings together</div>}
      <div className="muted">{pinned === c.mask ? 'Click to unpin' : 'Click to pin'}</div>
    </>
  );

  return (
    <div ref={ref} className="chart upset" style={{ overflowX: svgW > width + 1 ? 'auto' : 'visible' }}>
      <p className="upset-tip" data-testid="upset-tip">
        <span aria-hidden>ⓘ</span> Click a column or a finding name for details
      </p>
      <svg
        width={svgW}
        height={svgH}
        role="group"
        aria-label={`UpSet plot of ${sel.length} findings`}
        data-denominator={v.denominator}
        onMouseLeave={() => { setHoverCol(null); setHoverRow(null); tip.hide(); }}
      >
        {/* alternating row stripes */}
        {rowOrder.map((s, r) => (
          <rect
            key={`stripe${s}`}
            x={0}
            y={matrixTop + r * rowH}
            width={svgW}
            height={rowH}
            className={`upset-stripe ${r % 2 ? 'odd' : ''} ${hoverRow === s || focus === sel[s] ? 'hl' : ''}`}
          />
        ))}

        {/* intersection-size axis */}
        <g transform={`translate(${left},${top})`}>
          {y.ticks(4).map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line x1={0} x2={plotW} className="grid-line" />
              <text x={-6} dy="0.32em" textAnchor="end" className="tick-text">{fmtShort(t)}</text>
            </g>
          ))}
          <text className="axis-label" x={-left + 4} y={-top + 14} textAnchor="start">
            # {unitWord} {what}
          </text>
        </g>

        {/* columns */}
        {shown.map((c, ci) => {
          const x0 = left + ci * colW;
          const cx = x0 + colW / 2;
          const inc = rowOrder.filter((s) => c.mask & (1 << s));
          const ys = inc.map(rowY);
          const isActive = active === c.mask;
          const rowHit = hoverRow !== null && !!(c.mask & (1 << hoverRow));
          const bw = Math.max(4, colW * 0.68);
          const e = exp[ci];
          const labelY = top + y(Math.max(c.count, e)) - (e > c.count ? 7 : 5); // keep the count clear of the expected mark
          return (
            <g
              key={c.mask}
              className={`upset-col ${isActive ? 'active' : ''} ${pinned === c.mask ? 'pinned' : ''}`}
              data-count={c.count}
              tabIndex={0}
              role="button"
              aria-pressed={pinned === c.mask}
              aria-label={`${comboName(c.mask)}: ${c.count} ${unitWord}; ${Math.round(e)} expected if independent`}
              data-expected={e.toFixed(2)}
              onMouseMove={(ev) => { setHoverCol(c.mask); tip.show(ev, comboTip(c, e)); }}
              onMouseLeave={() => { setHoverCol(null); tip.hide(); }}
              onFocus={(ev) => {
                setHoverCol(c.mask);
                const r = ev.currentTarget.getBoundingClientRect();
                tip.show({ clientX: r.right, clientY: r.top + 40 }, comboTip(c, e));
              }}
              onBlur={() => { setHoverCol(null); tip.hide(); }}
              onClick={() => onPin(c.mask)}
              onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onPin(c.mask))}
            >
              <rect className="upset-hit" x={x0} y={top - 4} width={colW} height={svgH - top - 30} />
              <rect
                className="upset-bar"
                x={cx - bw / 2}
                y={top + y(c.count)}
                width={bw}
                height={Math.max(1, barsH - y(c.count))}
                fill={rowHit ? findingColor(findings, sel[hoverRow!]) : undefined}
              />
              <line className="upset-exp" x1={cx - bw / 2 - 2} x2={cx + bw / 2 + 2} y1={top + y(e)} y2={top + y(e)} />
              {rotateLabels ? (
                <text className="upset-count" transform={`translate(${cx + 3.5},${labelY + 1}) rotate(-90)`} textAnchor="start">
                  {fmtShort(c.count)}
                </text>
              ) : (
                <text className="upset-count" x={cx} y={labelY} textAnchor="middle">{fmtShort(c.count)}</text>
              )}
              {ys.length > 1 && <line className="upset-link" x1={cx} x2={cx} y1={Math.min(...ys)} y2={Math.max(...ys)} />}
              {rowOrder.map((s) => (
                c.mask & (1 << s) ? (
                  <circle key={s} cx={cx} cy={rowY(s)} r={dotR} className="upset-dot on" style={{ fill: findingColor(findings, sel[s]) }} />
                ) : (
                  <circle key={s} cx={cx} cy={rowY(s)} r={dotR} className="upset-dot" />
                )
              ))}
            </g>
          );
        })}

        {/* set rows: name + set-size bar (grows leftward toward the name) */}
        {rowOrder.map((s) => {
          const f = sel[s];
          const yc = rowY(s);
          const bwid = setX(v.totals[s]);
          const color = findingColor(findings, f);
          const setTip = (
            <>
              <b>{prettyFinding(f)}</b>
              <div>{fmt(v.totals[s])} {unitWord} with this finding (any combination)</div>
              <div>{pct(v.totals[s] / v.denominator, 2)} of all filtered {unitWord}</div>
              <div className="muted">Click to see what co-occurs with it</div>
            </>
          );
          return (
            <g
              key={f}
              className={`upset-set ${focus === f ? 'focused' : ''}`}
              tabIndex={0}
              role="button"
              aria-label={`${prettyFinding(f)}: ${v.totals[s]} ${unitWord}. Show co-occurrence.`}
              onMouseMove={(e) => { setHoverRow(s); tip.show(e, setTip); }}
              onMouseLeave={() => { setHoverRow(null); tip.hide(); }}
              onFocus={() => setHoverRow(s)}
              onBlur={() => setHoverRow(null)}
              onClick={() => onFocusSet(f)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onFocusSet(f))}
            >
              <rect className="upset-hit" x={0} y={yc - rowH / 2} width={left - 4} height={rowH} />
              <circle cx={8} cy={yc} r={4.5} fill={color} />
              <text className="row-label upset-name" x={18} y={yc} dy="0.35em">{prettyFinding(f)}</text>
              <rect className="upset-setbar" x={left - 6 - bwid} y={yc - rowH * 0.32} width={Math.max(1, bwid)} height={rowH * 0.64} fill={color} />
              {!narrow && (
                <text className="upset-setcount" x={left - 10 - bwid} y={yc} dy="0.35em" textAnchor="end">{fmtShort(v.totals[s])}</text>
              )}
            </g>
          );
        })}
        <text className="axis-label" x={labelW + setW / 2} y={matrixTop + rowH * sel.length + 22} textAnchor="middle">
          {narrow ? `# ${unitWord}` : `Total ${unitWord} per finding`}
        </text>
        <text className="axis-label" x={left + plotW / 2} y={matrixTop + rowH * sel.length + 22} textAnchor="middle">
          {narrow ? 'Combination' : 'Combination (coloured = present, grey = absent)'}
        </text>
      </svg>
    </div>
  );
}

// ------------------------------------------------------------------ conditional panel
function ratioText(r: number) {
  return r >= 10 ? `×${Math.round(r)}` : `×${r.toFixed(1)}`;
}

const SMALL_N = 30;

function Conditional({
  cond, findings, sel, unitWord, pinned, exactCount, onFocus, onClear,
}: {
  cond: GivenResult;
  findings: readonly string[];
  sel: string[];
  unitWord: string;
  pinned: boolean;
  exactCount: number | null;
  onFocus: (f: string) => void;
  onClear: () => void;
}) {
  const { given, base, denominator } = cond;
  const rows = cond.rows
    .map((r) => ({ ...r, share: base ? r.both / base : 0, overallShare: denominator ? r.overall / denominator : 0 }))
    .sort((a, b) => b.share - a.share || b.overallShare - a.overallShare);
  const and = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const givenText = and(given.map(prettyFinding));
  return (
    <div className="detail-box cond-box" data-testid="conditional">
      <div className="detail-head">
        <h4>
          Given{' '}
          {given.map((f, i) => (
            <span key={f}>
              {i > 0 && (i === given.length - 1 ? ' and ' : ', ')}
              <span style={{ color: findingColor(findings, f) }}>{prettyFinding(f)}</span>
            </span>
          ))}
          , how often is each other finding present?
        </h4>
        {pinned && <button type="button" className="link" onClick={onClear}>Unpin column</button>}
      </div>
      <p className="hint">
        Denominator: the <b data-testid="cond-base">{fmt(base)}</b> {unitWord} that have {given.length > 1 ? 'all of ' : ''}
        {givenText} ({pct(denominator ? base / denominator : null, 1)} of {fmt(denominator)} filtered {unitWord}), whatever else they have.
        {exactCount !== null && given.length > 0 && (
          <> The pinned column counts the {fmt(exactCount)} of them with <i>exactly</i> these selected findings.</>
        )}{' '}
        Bars: % of them that also have each finding (an {unitWord.slice(0, -1)} can have several, so bars do not sum to 100%).{' '}
        <span className="cond-tick-key" aria-hidden /> = that finding’s rate among all filtered {unitWord}; ×N = how many times more (or less)
        common it is given {givenText}. All 14 findings are listed; ones not selected in the plot are in italics. Click a column or finding
        name in the plot to change.
      </p>
      {base === 0 ? (
        <p className="muted">No filtered {unitWord} have {given.length > 1 ? 'all of ' : ''}{givenText}.</p>
      ) : (
        <>
          {base < SMALL_N && (
            <p className="warn" data-testid="small-n">
              Only {fmt(base)} {unitWord} in this group, so these percentages are unstable. Treat them as rough.
            </p>
          )}
          <ul className="cond-bars">
            {rows.map((r) => {
              const lift = r.overallShare ? r.share / r.overallShare : null;
              const inSel = sel.includes(r.finding);
              return (
                <li key={r.finding}>
                  {inSel ? (
                    <button type="button" className="cond-name link" onClick={() => onFocus(r.finding)} title={`Show co-occurrence given ${prettyFinding(r.finding)}`}>
                      {prettyFinding(r.finding)}
                    </button>
                  ) : (
                    <span className="cond-name unselected" title="Not selected in the plot">{prettyFinding(r.finding)}</span>
                  )}
                  <span className="cond-track" aria-hidden>
                    <span className="cond-fill" style={{ width: `${r.share * 100}%`, background: findingColor(findings, r.finding) }} />
                    <span className="cond-tick" style={{ left: `${r.overallShare * 100}%` }} />
                  </span>
                  <span className="cond-val">
                    {pct(r.share)} <span className="muted">({fmt(r.both)})</span>
                  </span>
                  <span
                    className={`cond-lift ${lift !== null && lift >= 1.5 ? 'up' : lift !== null && lift <= 0.67 ? 'down' : ''}`}
                    title={`Overall rate ${pct(r.overallShare, 1)} (${fmt(r.overall)} of ${fmt(denominator)})`}
                  >
                    {lift === null ? '–' : ratioText(lift)}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
