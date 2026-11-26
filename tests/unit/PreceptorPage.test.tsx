import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Supabase is mocked: these tests never touch the live database.
const api = vi.hoisted(() => ({
  loadOverrides: vi.fn(),
  loadCustomProviders: vi.fn(),
  saveOverrides: vi.fn(),
  submitNote: vi.fn(),
}));
vi.mock('../../src/lib/api', () => api);

import PreceptorPage from '../../src/pages/PreceptorPage';

function renderPage() {
  return render(<MemoryRouter><PreceptorPage /></MemoryRouter>);
}

beforeEach(() => {
  vi.useRealTimers();
  Object.values(api).forEach(f => f.mockReset());
  api.loadOverrides.mockResolvedValue({
    'Alan Chu||Santa Monica|mon|pm': { key: 'Alan Chu||Santa Monica|mon|pm', avail: false, pref: false, updated_by: 'Alan Chu', updated_at: Date.now() },
  });
  api.loadCustomProviders.mockResolvedValue([{ name: 'Nova Newdoc', cred: 'DO', tier: 'md', locs: ['Torrance'] }]);
  api.saveOverrides.mockResolvedValue(undefined);
  api.submitNote.mockResolvedValue(undefined);
  Element.prototype.scrollIntoView = vi.fn();
});

describe('PreceptorPage', () => {
  it('shows every location and applies saved overrides', async () => {
    renderPage();
    const sm = await screen.findByRole('region', { name: 'Santa Monica' });
    expect(screen.getByRole('region', { name: 'Westlake Village' })).toBeInTheDocument();
    const alan = within(sm).getByText('Alan Chu').closest('.provider-row') as HTMLElement;
    const monday = alan.querySelectorAll('.day-cell')[0];
    // Template has Alan Mon AM+PM; the saved override turned PM off
    expect(within(monday as HTMLElement).getByText('AM')).toBeInTheDocument();
    expect(within(monday as HTMLElement).queryByText('PM')).toBeNull();
  });

  it('lists coordinator-added providers in the name picker and grid', async () => {
    renderPage();
    await screen.findByRole('region', { name: 'Torrance' });
    expect(screen.getByRole('option', { name: 'Nova Newdoc' })).toBeInTheDocument();
  });

  it('shows blocked providers as do-not-schedule', async () => {
    renderPage();
    await screen.findByRole('region', { name: 'Torrance' });
    expect(screen.getAllByText(/DO NOT SCHEDULE — blocked until further notice/).length).toBeGreaterThan(0);
  });

  it('saves a toggled slot once, after a short pause, with the preceptor name', async () => {
    renderPage();
    await screen.findByRole('region', { name: 'Santa Monica' });
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText('I am:'), { target: { value: 'Katie Hu' } });
    const btn = screen.getAllByRole('button', { name: 'Wednesday PM at Santa Monica' })[0];
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(api.saveOverrides).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1000); });
    vi.useRealTimers();
    await waitFor(() => expect(api.saveOverrides).toHaveBeenCalledTimes(1));
    const rows = api.saveOverrides.mock.calls[0][0];
    expect(rows).toEqual([expect.objectContaining({
      key: 'Katie Hu||Santa Monica|wed|pm', avail: true, pref: false, updated_by: 'Katie Hu',
    })]);
    expect(await screen.findByText('✓ Saved for everyone')).toBeInTheDocument();
  });

  it('keeps the edit and shows an error when saving fails', async () => {
    api.saveOverrides.mockRejectedValue(new Error('offline'));
    renderPage();
    await screen.findByRole('region', { name: 'Santa Monica' });
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText('I am:'), { target: { value: 'Katie Hu' } });
    const btn = screen.getAllByRole('button', { name: 'Wednesday PM at Santa Monica' })[0];
    fireEvent.click(btn);
    await act(async () => { vi.advanceTimersByTime(1000); });
    vi.useRealTimers();
    expect(await screen.findByText('Could not save — check connection')).toBeInTheDocument();
    expect(btn).toHaveAttribute('aria-pressed', 'true');
  });

  it('submits a note for the selected preceptor', async () => {
    renderPage();
    await screen.findByRole('region', { name: 'Santa Monica' });
    fireEvent.change(screen.getByLabelText('I am:'), { target: { value: 'Mary Fok' } });
    const submit = screen.getByRole('button', { name: 'Submit Note' });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Note for the coordinator'), { target: { value: ' Out 12/24 ' } });
    fireEvent.click(submit);
    await waitFor(() => expect(api.submitNote).toHaveBeenCalledWith('Mary Fok', 'Out 12/24'));
    expect(await screen.findByText('✓ Note submitted!')).toBeInTheDocument();
  });
});
