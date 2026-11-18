import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { AgentUi, hasReplyCard } from './AgentUi';
import { replyCards } from './changeCards.fixture';

const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

describe('ReplyCard', () => {
  it('shows an answer with its sections in plain words', async () => {
    render(<AgentUi messages={[replyCards.answer]} onAction={jest.fn()} />);

    const card = await screen.findByRole('group', {
      name: 'What this check does',
    });
    expect(
      within(card).getByText(
        'Main branch must be protected and require 2 approvals',
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/It passes when the main branch is protected/),
    ).toBeInTheDocument();
    expect(within(card).getByText('What it checks')).toBeInTheDocument();
    expect(
      within(card).getByText('Approving reviews required'),
    ).toBeInTheDocument();
    expect(within(card).getByText('2 or more')).toBeInTheDocument();
    expect(within(card).queryByRole('button')).toBeNull();
  });

  it('highlights the question it asks', async () => {
    render(<AgentUi messages={[replyCards.question]} onAction={jest.fn()} />);

    const card = await screen.findByRole('group', {
      name: 'Which entity kind?',
    });
    expect(within(card).getByText('Which kind should it run on?').tagName).toBe(
      'SPAN',
    );
  });

  it('sends the sentence of the answer clicked', async () => {
    const onAction = jest.fn();
    render(<AgentUi messages={[replyCards.question]} onAction={onAction} />);

    const card = await screen.findByRole('group', {
      name: 'Which entity kind?',
    });
    expect(within(card).getByText('Pick one')).toBeInTheDocument();
    await click(within(card).getByRole('button', { name: 'APIs' }));

    await waitFor(() =>
      expect(onAction).toHaveBeenCalledWith('Run it on APIs'),
    );
  });

  it('sends what is typed', async () => {
    const onAction = jest.fn();
    render(<AgentUi messages={[replyCards.question]} onAction={onAction} />);

    const card = await screen.findByRole('group', {
      name: 'Which entity kind?',
    });
    const box = within(card).getByRole('textbox', {
      name: 'Your answer',
    });
    expect(box).toHaveAttribute('placeholder', 'Or type another kind');
    await act(async () => {
      fireEvent.change(box, { target: { value: 'Systems' } });
    });
    await click(within(card).getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(onAction).toHaveBeenCalledWith('Systems'));
  });

  it('can not be answered once a newer message follows', async () => {
    const onAction = jest.fn();
    render(
      <AgentUi messages={[replyCards.question]} disabled onAction={onAction} />,
    );

    const card = await screen.findByRole('group', {
      name: 'Which entity kind?',
    });
    const pick = within(card).getByRole('button', { name: 'Components' });
    expect(pick).toBeDisabled();
    await click(pick);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('wraps a long value under its label instead of squeezing the label', async () => {
    render(<AgentUi messages={[replyCards.longValues]} onAction={jest.fn()} />);

    const card = await screen.findByRole('group', {
      name: 'README file check',
    });
    const label = within(card).getByText('CODEOWNERS');
    const value = within(card).getByText(
      'Whether the evaluated branch has a CODEOWNERS file in .github/, the root or docs/',
    );
    // The row wraps; the value may break lines and the label keeps a width.
    expect(getComputedStyle(label.parentElement!).flexWrap).toBe('wrap');
    expect(getComputedStyle(value).whiteSpace).not.toBe('nowrap');
    expect(getComputedStyle(label).minWidth).toBe('min(10em, 100%)');
  });

  it('replaces the reply text', () => {
    expect(hasReplyCard([replyCards.answer])).toBe(true);
    expect(hasReplyCard([replyCards.question])).toBe(true);
  });
});

describe('ReplyCard suggestions with the drawer’s message box', () => {
  const suggestions = {
    version: '1.0',
    createSurface: {
      surfaceId: 'reply-ideas',
      catalogId: 'openchoreo.dev:portal-assistant/v1',
      components: [
        {
          id: 'root',
          component: 'ReplyCard',
          title: 'Ways to improve this check',
          summary: 'It only asks for branch protection.',
          sections: [],
          choices: ['choice_0', 'choice_1'],
          answer: ['answer'],
        },
        ...[
          ['Require 2 approvals', 'Also require 2 approving reviews'],
          ['Require status checks', 'Also require status checks'],
        ].map(([label, text], i) => ({
          id: `choice_${i}`,
          component: 'PickRow',
          label,
          text,
          action: { event: { name: 'pick_choice', userMessage: text } },
        })),
        {
          id: 'answer',
          component: 'AskField',
          placeholder: 'Or type your own',
          value: { '@path': '/reply/text' },
          action: {
            event: {
              name: 'type_answer',
              userMessage: { '@path': '/reply/text' },
            },
          },
        },
      ],
    },
  };

  const open = async (picked: string[] = []) => {
    const composer = {
      write: jest.fn(),
      focus: jest.fn(),
      picked,
      toggle: jest.fn(),
    };
    const onAction = jest.fn();
    render(
      <AgentUi
        messages={[suggestions]}
        onAction={onAction}
        composer={composer}
      />,
    );
    const card = await screen.findByRole('group', {
      name: 'Ways to improve this check',
    });
    return { card, composer, onAction };
  };

  it('ticks a suggestion instead of sending it', async () => {
    const { card, composer, onAction } = await open();
    expect(within(card).getByText('Choose any, then Send')).toBeInTheDocument();

    await click(
      within(card).getByRole('checkbox', { name: 'Require 2 approvals' }),
    );

    expect(composer.toggle).toHaveBeenCalledWith(
      'Also require 2 approving reviews',
      'Require 2 approvals',
    );
    expect(onAction).not.toHaveBeenCalled();
    expect(composer.write).not.toHaveBeenCalled();
    expect(
      within(card).queryByRole('button', { name: /before sending/ }),
    ).toBeNull();
    expect(
      within(card).getByRole('button', { name: 'Type your own' }),
    ).toBeInTheDocument();
  });

  it('shows the suggestions already ticked', async () => {
    const { card } = await open(['Also require status checks']);

    expect(
      within(card).getByRole('checkbox', { name: 'Require status checks' }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      within(card).getByRole('checkbox', { name: 'Require 2 approvals' }),
    ).toHaveAttribute('aria-checked', 'false');
  });
});
