import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// PlannerPage imports the Supabase layer; mock it so nothing touches the live database.
vi.mock('../../src/lib/api', () => ({}));

import { RulesGuidePanel } from '../../src/components/RulesGuidePanel';
import { GUIDE_STEPS, ROTATOR_RULES } from '../../src/data/guide';
import { PANELS } from '../../src/pages/PlannerPage';

const ALL = PANELS.flatMap(s => s.items);
const label = (id: string) => ALL.find(p => p.id === id)?.label;

describe('guide content', () => {
  it('every step points at a real planner panel', () => {
    for (const s of GUIDE_STEPS) {
      expect(s.panel, s.title).toBeDefined();
      expect(label(s.panel!), `${s.title} → ${s.panel}`).toBeDefined();
    }
  });

  it('step text names panels by their current labels', () => {
    const texts = GUIDE_STEPS.map(s => {
      const { container, unmount } = render(<>{s.body}</>);
      const t = container.textContent ?? '';
      unmount();
      return t;
    });
    GUIDE_STEPS.forEach((s, i) => {
      if (texts[i].startsWith('Go to ')) expect(texts[i], s.title).toMatch(new RegExp(`^Go to ${label(s.panel!)} `));
    });
    // The legacy guide used old names; make sure none slipped back in.
    expect(texts.join(' ')).not.toMatch(/Upload Files|Rotator Email\b|Provider Grid/);
  });

  it('has one card per rotator type', () => {
    expect(ROTATOR_RULES.flat().map(r => r.id)).toEqual(['ms4', 'cherng', 'residents', 'fellows', 'visiting']);
  });
});

describe('RulesGuidePanel', () => {
  it('renders the checklist and rule cards', () => {
    render(<RulesGuidePanel />);
    const steps = within(screen.getByRole('region', { name: 'How to Use This System' })).getAllByRole('listitem');
    expect(steps).toHaveLength(GUIDE_STEPS.length);
    expect(screen.getByRole('region', { name: /Universal Hard Rules/ })).toHaveTextContent('Never 2 acupuncturists on the same day');
    expect(screen.getByRole('region', { name: 'MS4ME 207.01' })).toHaveTextContent('~7 clinical days');
    // No navigation callback → no Open buttons
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('Open buttons switch to the step’s panel', () => {
    const onOpen = vi.fn();
    render(<RulesGuidePanel onOpen={onOpen} panelLabel={label} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Availability (step 1)' }));
    expect(onOpen).toHaveBeenCalledWith('availability');
    fireEvent.click(screen.getByRole('button', { name: 'Open Weekly Email (step 6)' }));
    expect(onOpen).toHaveBeenLastCalledWith('weekly');
    expect(screen.getAllByRole('button')).toHaveLength(GUIDE_STEPS.length);
  });
});
