import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Supabase is mocked: these tests never touch the live database.
const api = vi.hoisted(() => ({
  loadOverrides: vi.fn(),
  loadCustomProviders: vi.fn(),
  loadConfirmations: vi.fn(),
  saveOverrides: vi.fn(),
  confirmAvailability: vi.fn(),
  submitNote: vi.fn(),
}));
vi.mock('../../src/lib/api', () => api);

import PreceptorPage from '../../src/pages/PreceptorPage';

function renderPage() {
  return render(<MemoryRouter><PreceptorPage /></MemoryRouter>);
}

async function pick(name: string) {
  const select = await screen.findByLabelText('I am:');
  await waitFor(() => expect(select).not.toBeDisabled());
  fireEvent.change(select, { target: { value: name } });
  return screen.getByRole('region', { name: 'My week' });
}

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  Object.values(api).forEach(f => f.mockReset());
  api.loadOverrides.mockResolvedValue({
    'Alan Chu||Santa Monica|mon|pm': { key: 'Alan Chu||Santa Monica|mon|pm', avail: false, pref: false, updated_by: 'Alan Chu', updated_at: Date.now() },
  });
  api.loadCustomProviders.mockResolvedValue([{ name: 'Nova Newdoc', cred: 'DO', tier: 'md', locs: ['Torrance'] }]);
  api.loadConfirmations.mockResolvedValue({});
  api.saveOverrides.mockResolvedValue(undefined);
  api.confirmAvailability.mockResolvedValue(undefined);
  api.submitNote.mockResolvedValue(undefined);
});

describe('PreceptorPage', () => {
  it('shows only a name picker until a name is chosen, and never other preceptors\' weeks', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByLabelText('I am:')).not.toBeDisabled());
    expect(screen.queryByRole('region', { name: 'My week' })).toBeNull();
    expect(screen.getByText('Pick your name to see and update your week.')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Nova Newdoc' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /at Santa Monica/ })).toHaveLength(0);
  });

  it('shows my week with saved overrides applied, and only my slots', async () => {
    renderPage();
    const card = await pick('Alan Chu');
    // Template has Alan Mon AM+PM; the saved override turned PM off
    expect(within(card).getByRole('button', { name: 'Monday AM at Santa Monica: available' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Monday PM at Santa Monica: off' })).toBeInTheDocument();
    expect(within(card).getAllByRole('button', { name: /at / })).toHaveLength(10);
    expect(screen.getByText(/Last checked just now/)).toBeInTheDocument();
  });

  it('puts every site of a multi-site preceptor in one card', async () => {
    renderPage();
    const card = await pick('Edward Hui');
    expect(within(card).getByRole('group', { name: 'Santa Monica' })).toBeInTheDocument();
    expect(within(card).getByRole('group', { name: 'CSC Health' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Friday AM at CSC Health: available' })).toBeInTheDocument();
    expect(within(card).getByText(/Reservation required/)).toBeInTheDocument();
  });

  it('remembers the chosen name on this device', async () => {
    renderPage();
    await pick('Katie Hu');
    expect(localStorage.getItem('cewm-preceptor-name')).toBe('Katie Hu');
  });

  it('opens straight to a remembered name, and ignores one no longer on the list', async () => {
    localStorage.setItem('cewm-preceptor-name', 'Katie Hu');
    const { unmount } = renderPage();
    expect(await screen.findByRole('region', { name: 'My week' })).toHaveTextContent('Katie Hu');
    unmount();
    localStorage.setItem('cewm-preceptor-name', 'Someone Gone');
    renderPage();
    expect(await screen.findByText('Pick your name to see and update your week.')).toBeInTheDocument();
  });

  it('tells a blocked preceptor the coordinator has them as do-not-schedule', async () => {
    renderPage();
    const card = await pick('Lawrence Taw');
    expect(within(card).getByText(/do not schedule/)).toBeInTheDocument();
    expect(within(card).getByText(/blocked until further notice/)).toBeInTheDocument();
  });

  it('cycles a slot off → available → preferred and saves once, after a short pause, with the preceptor name', async () => {
    renderPage();
    const card = await pick('Katie Hu');
    vi.useFakeTimers();
    fireEvent.click(within(card).getByRole('button', { name: 'Wednesday PM at Santa Monica: off' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Wednesday PM at Santa Monica: available' }));
    expect(within(card).getByRole('button', { name: 'Wednesday PM at Santa Monica: preferred' })).toBeInTheDocument();
    expect(api.saveOverrides).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1000); });
    vi.useRealTimers();
    await waitFor(() => expect(api.saveOverrides).toHaveBeenCalledTimes(1));
    expect(api.saveOverrides.mock.calls[0][0]).toEqual([expect.objectContaining({
      key: 'Katie Hu||Santa Monica|wed|pm', avail: true, pref: true, updated_by: 'Katie Hu',
    })]);
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument();
  });

  it('keeps the edit and shows an error when saving fails', async () => {
    api.saveOverrides.mockRejectedValue(new Error('offline'));
    renderPage();
    const card = await pick('Katie Hu');
    vi.useFakeTimers();
    fireEvent.click(within(card).getByRole('button', { name: 'Wednesday PM at Santa Monica: off' }));
    await act(async () => { vi.advanceTimersByTime(1000); });
    vi.useRealTimers();
    expect(await screen.findByText('Could not save — check connection')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Wednesday PM at Santa Monica: available' })).toBeInTheDocument();
  });

  it('"My availability is correct" saves pending edits first, then stamps the confirmation', async () => {
    renderPage();
    const card = await pick('Katie Hu');
    expect(within(card).getByText('Not checked yet')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Monday PM at Santa Monica: off' }));
    fireEvent.click(within(card).getByRole('button', { name: '✓ My availability is correct' }));
    await waitFor(() => expect(api.confirmAvailability).toHaveBeenCalledWith('Katie Hu', expect.any(Number)));
    expect(api.saveOverrides).toHaveBeenCalledTimes(1);
    expect(api.saveOverrides.mock.invocationCallOrder[0]).toBeLessThan(api.confirmAvailability.mock.invocationCallOrder[0]);
    expect(await screen.findByText('✓ Thanks — marked as up to date')).toBeInTheDocument();
    expect(within(card).getByText('Last checked just now')).toBeInTheDocument();
  });

  it('still works when confirmations cannot be loaded', async () => {
    api.loadConfirmations.mockRejectedValue(new Error('relation does not exist'));
    renderPage();
    const card = await pick('Katie Hu');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(card).getByText('Not checked yet')).toBeInTheDocument();
  });

  it('sends a note for the selected preceptor', async () => {
    renderPage();
    await pick('Mary Fok');
    const send = screen.getByRole('button', { name: 'Send note' });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Note for the coordinator', { selector: 'textarea' }), { target: { value: ' Out 12/24 ' } });
    fireEvent.click(send);
    await waitFor(() => expect(api.submitNote).toHaveBeenCalledWith('Mary Fok', 'Out 12/24'));
    expect(await screen.findByText('✓ Note sent to the coordinator')).toBeInTheDocument();
  });
});
