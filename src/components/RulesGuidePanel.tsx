// Rules & Guide: the per-cycle checklist and the scheduling rules. Static content
// from src/data/guide.tsx; steps link to the panel where they happen.
import type { ReactNode } from 'react';
import '../styles/guide.css';
import { GUIDE_STEPS, HARD_RULES, PLANNING_TIPS, ROTATOR_RULES, type RotatorRules } from '../data/guide';

type Props = {
  /** Opens another planner panel. */
  onOpen?: (panelId: string) => void;
  /** Panel id → label, for the "Open" buttons. */
  panelLabel?: (panelId: string) => string | undefined;
};

export function RulesGuidePanel({ onOpen, panelLabel }: Props) {
  return (
    <div className="panel-body guide">
      <section className="card" aria-labelledby="guide-steps-h">
        <div className="card-head"><span aria-hidden>📝</span><div>
          <div className="card-title" id="guide-steps-h">How to Use This System</div>
          <div className="card-sub">Step-by-step guide for each scheduling cycle</div></div></div>
        <ol className="card-body guide-steps">
          {GUIDE_STEPS.map((s, i) => {
            const label = s.panel ? panelLabel?.(s.panel) : undefined;
            return (
              <li key={i} className="guide-step">
                <span className="guide-num" aria-hidden>{i + 1}</span>
                <div>
                  <div className="guide-step-title"><strong>{s.title}</strong>
                    {onOpen && s.panel && label && (
                      <button className="btn btn-ghost btn-sm" onClick={() => onOpen(s.panel!)}
                        aria-label={`Open ${label} (step ${i + 1})`}>Open {label} →</button>
                    )}
                  </div>
                  <div className="guide-step-body">{s.body}</div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <RuleCard icon="🗓" title="Using the Planning Tab" id="guide-planning-h" items={PLANNING_TIPS} />
      <RuleCard icon="⚠️" title="Universal Hard Rules — All Rotator Types" id="guide-hard-h" items={HARD_RULES} warn />

      <div className="two-col">
        {ROTATOR_RULES.map((col, i) => (
          <div className="guide-col" key={i}>
            {col.map(r => <RotatorCard key={r.id} r={r} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

function RuleCard({ icon, title, id, items, warn, tag }: {
  icon: string; title: ReactNode; id: string; items: ReactNode[]; warn?: boolean; tag?: ReactNode;
}) {
  return (
    <section className={'card' + (warn ? ' guide-warn' : '')} aria-labelledby={id}>
      <div className="card-head"><span aria-hidden>{icon}</span>
        <div className="card-title" id={id}>{tag}{title}</div></div>
      <ul className="card-body guide-list">
        {items.map((it, i) => <li key={i}>{it}</li>)}
      </ul>
    </section>
  );
}

function RotatorCard({ r }: { r: RotatorRules }) {
  return (
    <RuleCard icon={r.icon} id={`guide-${r.id}-h`} items={r.rules} title={r.title}
      tag={<span className={`tag tag-${r.tag}`}>{r.tagLabel}</span>} />
  );
}
