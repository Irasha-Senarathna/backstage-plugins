import { act, render, screen, within } from '@testing-library/react';
import type { DryRunResult } from '../../api/PortalAssistantApi';
import { LiveProgressCard } from './LiveProgressCard';

const failed: DryRunResult = {
  type: 'dry_run_result',
  status: 'failed',
  title: 'order-api',
  subtitle: 'Component',
  summary: "order-api doesn't meet this rule.",
  sections: [
    {
      label: 'What the rule needs',
      lines: [{ label: 'Repository visibility', value: 'private' }],
    },
    {
      label: 'What order-api has',
      lines: [{ label: 'Repository visibility', value: 'public' }],
    },
  ],
};

describe('LiveProgressCard', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('says it is thinking before the first step', () => {
    render(<LiveProgressCard steps={[]} startedAt={Date.now()} />);

    const card = screen.getByRole('status', { name: 'Working on your check' });
    expect(within(card).getByText('Thinking')).toBeInTheDocument();
    expect(within(card).queryByRole('listitem')).toBeNull();
  });

  it('ticks the steps that are done and spins on the current one', () => {
    render(
      <LiveProgressCard
        steps={['Checking the rule', 'Writing the reply']}
        startedAt={Date.now()}
      />,
    );

    const [checked, writing] = screen.getAllByRole('listitem');
    expect(within(checked).getByText('Checking the rule')).toBeInTheDocument();
    expect(within(checked).getByTitle('Done')).toBeInTheDocument();
    expect(within(checked).queryByRole('progressbar')).toBeNull();
    expect(within(writing).getByText('Writing the reply')).toBeInTheDocument();
    expect(
      within(writing).getByRole('progressbar', { name: 'In progress' }),
    ).toBeInTheDocument();
  });

  it('counts the seconds since the turn started', () => {
    jest.useFakeTimers();
    render(
      <LiveProgressCard steps={['Checking the rule']} startedAt={Date.now()} />,
    );
    expect(screen.getByText('· 0s', { exact: false })).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    expect(screen.getByText('· 3s', { exact: false })).toBeInTheDocument();
  });

  it('once ready, ticks every step and says how long it took', () => {
    jest.useFakeTimers();
    const startedAt = Date.now();
    jest.advanceTimersByTime(9000);
    render(
      <LiveProgressCard
        steps={['Checking the rule', 'Writing the reply']}
        startedAt={startedAt}
        ready
      />,
    );

    const card = screen.getByRole('status', { name: 'Ready' });
    expect(within(card).getByText('Took 9s')).toBeInTheDocument();
    expect(within(card).getAllByTitle('Done')).toHaveLength(2);
    expect(within(card).queryByRole('progressbar')).toBeNull();

    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(within(card).getByText('Took 9s')).toBeInTheDocument();
  });

  it("shows a dry-run's result in its test card's words", () => {
    render(
      <LiveProgressCard
        steps={['Testing the check']}
        result={failed}
        startedAt={Date.now()}
      />,
    );

    const card = screen.getByRole('status');
    expect(within(card).getByText('Test on order-api')).toBeInTheDocument();
    expect(within(card).getByText('Failed')).toBeInTheDocument();
    expect(
      within(card).getByText("order-api doesn't meet this rule."),
    ).toBeInTheDocument();
    expect(within(card).getByText('What the rule needs')).toBeInTheDocument();
    expect(within(card).getByText('private')).toBeInTheDocument();
    expect(within(card).getByText('What order-api has')).toBeInTheDocument();
    expect(within(card).getByText('public')).toBeInTheDocument();
  });
});
