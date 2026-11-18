import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { AssistantChatDrawer } from './AssistantChatDrawer';
import type { StreamEvent } from '../../api/PortalAssistantApi';
import {
  changeCards,
  messageCards,
  replyCards,
  saveCards,
} from '../AgentUi/changeCards.fixture';

// Hoisted spies — see InvestigateLogButton.test.tsx for the rationale.
// Jest hoists jest.mock above imports, so factories cannot close over
// outer variables; they dereference this holder at call time instead.
type StreamRequest = {
  messages: Array<{ role: string; content: string }>;
  scope?: Record<string, unknown>;
};
const holder: {
  streamChat: jest.Mock<
    Promise<void>,
    [StreamRequest, (event: StreamEvent) => void]
  >;
  warmup: jest.Mock<Promise<void>, []>;
  pathname: string;
  onEvent: ((event: StreamEvent) => void) | null;
  resolveStream: (() => void) | null;
  lastRequest: StreamRequest | null;
} = {
  // Reassigned per-test in beforeEach; declared here so the jest.mock
  // factory closures can refer to ``holder.streamChat``.
  streamChat: jest.fn(),
  warmup: jest.fn(),
  pathname: '/catalog/shop/component/svc-a',
  onEvent: null,
  resolveStream: null,
  lastRequest: null,
};

// ``mock`` prefix: jest lets the hoisted factory below refer to it.
const mockConfirmChange = jest.fn();
const mockQueryEntities = jest.fn();
// One object for every API, the assistant's and the catalog's, and the same
// instance on every render like the real useApi: the component picker
// searches again whenever its API changes.
const mockApi = {
  streamChat: (...args: Parameters<typeof holder.streamChat>) =>
    holder.streamChat(...args),
  warmup: () => holder.warmup(),
  confirmChange: (...args: unknown[]) => mockConfirmChange(...args),
  queryEntities: (...args: unknown[]) => mockQueryEntities(...args),
};

jest.mock('@backstage/core-plugin-api', () => ({
  // PortalAssistantApi.ts calls createApiRef at module load — keep a real-ish
  // stub so the import doesn't blow up during test setup.
  createApiRef: (config: { id: string }) => ({ id: config.id }),
  useApi: () => mockApi,
}));

// The real package needs the rest of core-plugin-api; the picker only
// needs the catalog's API ref.
jest.mock('@backstage/plugin-catalog-react', () => ({
  catalogApiRef: { id: 'plugin.catalog.service' },
}));

jest.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: holder.pathname }),
}));

// react-markdown is ESM and renders nothing useful in jsdom without a
// transform shim — substitute a passthrough so assertions can match the
// raw markdown text rendered into the bubble.
jest.mock('react-markdown', () => ({
  __esModule: true,
  default: ({ children }: { children?: string }) => (
    <div data-testid="markdown">{children}</div>
  ),
}));

jest.mock('remark-gfm', () => ({ __esModule: true, default: () => () => {} }));

// remend self-heals partial markdown; for the test we don't care about
// what it does internally — just return input verbatim.
jest.mock('remend', () => ({
  __esModule: true,
  default: (text: string) => text,
}));

function sendMessage(text: string) {
  const composer = screen.getByPlaceholderText(
    /message portal assistant/i,
  ) as HTMLTextAreaElement;
  fireEvent.change(composer, { target: { value: text } });
  // The Send IconButton's aria label is the title "Send (Enter)" — fall
  // back to the keyboard shortcut to keep this resilient.
  fireEvent.keyDown(composer, { key: 'Enter', code: 'Enter' });
}

/** Answers a check authoring chat's first card: how the user wants to work. */
function pickLevel(label = 'I know what I want') {
  fireEvent.click(screen.getByText(label));
}

async function fireStreamEvent(event: StreamEvent) {
  if (!holder.onEvent) {
    throw new Error('streamChat has not been called yet');
  }
  await act(async () => {
    holder.onEvent!(event);
  });
}

async function finishStream() {
  await act(async () => {
    holder.resolveStream?.();
    // Flush microtasks so the trailing setIsSending(false) and any
    // queued state updates land before assertions run.
    await Promise.resolve();
  });
}

beforeEach(() => {
  holder.pathname = '/catalog/shop/component/svc-a';
  holder.onEvent = null;
  holder.resolveStream = null;
  holder.lastRequest = null;
  holder.warmup = jest.fn().mockResolvedValue(undefined);
  mockQueryEntities.mockResolvedValue({
    items: [
      {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'order-api', namespace: 'default' },
      },
    ],
  });
  holder.streamChat = jest
    .fn<Promise<void>, [StreamRequest, (event: StreamEvent) => void]>()
    .mockImplementation((req, onEvent) => {
      holder.lastRequest = req;
      holder.onEvent = onEvent;
      return new Promise<void>(resolve => {
        holder.resolveStream = resolve;
      });
    });

  // navigator.clipboard isn't defined in jsdom — stub a writeText spy.
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: jest.fn().mockResolvedValue(undefined) },
  });
});

const baseProps = {
  open: true,
  onClose: jest.fn(),
};

describe('AssistantChatDrawer fix-prompt banner', () => {
  it('does not render the banner when the assistant turn has no fix_prompt', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('list things');
    await fireStreamEvent({
      type: 'done',
      message: 'OK here is a list.',
    } as StreamEvent);
    await finishStream();

    // Banner label text from the drawer's banner JSX.
    expect(screen.queryByText(/prompt for ai agents/i)).not.toBeInTheDocument();
    // The text-button "Copy" only ships inside the banner today, so its
    // absence is a second, independent assertion of the same gate.
    expect(
      screen.queryByRole('button', { name: /copy diagnosis as a prompt/i }),
    ).not.toBeInTheDocument();
  });

  it('renders the banner + Copy button when the done event supplies a fix_prompt', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('why did the build fail?');
    await fireStreamEvent({
      type: 'done',
      message: '**What happened**\n\nIt failed.',
      fix_prompt: 'paste me into CodeRabbit',
    } as StreamEvent);
    await finishStream();

    expect(screen.getByText(/prompt for ai agents/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /copy diagnosis as a prompt/i }),
    ).toBeInTheDocument();
  });

  it('writes the backend-supplied prompt verbatim to the clipboard on Copy', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('why did the build fail?');
    const prompt = '```text\nERR foo\n```\nRepo: https://github.com/x/y';
    await fireStreamEvent({
      type: 'done',
      message: 'It failed.',
      fix_prompt: prompt,
    } as StreamEvent);
    await finishStream();

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /copy diagnosis as a prompt/i }),
      );
      // Drain the async clipboard write so the Snackbar toast lands.
      await Promise.resolve();
      await Promise.resolve();
    });

    // The drawer never synthesises — what the backend sent is what
    // lands on the clipboard. If this ever drifts, the frontend is
    // re-adding framing the agent's prompt-template already forbids.
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(prompt);
    expect(
      screen.getByText(/copied — paste into your ai coding assistant/i),
    ).toBeInTheDocument();
  });

  it('toggles the inline preview via the expand chevron', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('why?');
    const prompt = 'verbatim error excerpt for AI';
    await fireStreamEvent({
      type: 'done',
      message: 'It failed.',
      fix_prompt: prompt,
    } as StreamEvent);
    await finishStream();

    // Collapsed by default — the prompt text is not in the DOM until
    // the chevron toggles the <pre> open. Use an exact match so we
    // don't accidentally pick up the banner's label text.
    expect(screen.queryByText(prompt)).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /show the generated prompt/i }),
    );
    expect(screen.getByText(prompt)).toBeInTheDocument();

    // Same button, now its aria-label flips to "Hide ...".
    fireEvent.click(
      screen.getByRole('button', { name: /hide the generated prompt/i }),
    );
    expect(screen.queryByText(prompt)).not.toBeInTheDocument();
  });

  it('falls back to execCommand, cleans up the textarea, and reports failure when the command returns false', async () => {
    // The execCommand path runs on http-served Backstage installs that
    // can't reach navigator.clipboard. Two things matter for this path:
    //   1. The hidden textarea must be removed even if select()/copy
    //      throw or refuse — otherwise every click leaks an element.
    //   2. execCommand returns boolean. ``false`` (sandbox / focus
    //      rules / etc.) must surface a failure toast, not the
    //      "Copied" success message.
    // Remove the Clipboard API so the fallback branch fires.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    // jsdom doesn't ship document.execCommand as a real property, so
    // jest.spyOn rejects it. Assign a plain mock directly and restore
    // the original (likely ``undefined``) afterwards.
    const execMock = jest.fn().mockReturnValue(false);
    const originalExec = (
      document as Document & { execCommand?: typeof document.execCommand }
    ).execCommand;
    (
      document as Document & { execCommand: typeof document.execCommand }
    ).execCommand = execMock as unknown as typeof document.execCommand;

    try {
      render(<AssistantChatDrawer {...baseProps} />);
      sendMessage('why?');
      await fireStreamEvent({
        type: 'done',
        message: 'It failed.',
        fix_prompt: 'paste me',
      } as StreamEvent);
      await finishStream();

      const beforeTextareas = document.querySelectorAll('textarea').length;

      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: /copy diagnosis as a prompt/i }),
        );
        await Promise.resolve();
      });

      expect(execMock).toHaveBeenCalledWith('copy');
      // The fallback's off-screen textarea must be cleaned up.
      expect(document.querySelectorAll('textarea').length).toBe(
        beforeTextareas,
      );
      // Failure toast, not the success one.
      expect(
        screen.getByText(/copy failed — please copy manually/i),
      ).toBeInTheDocument();
    } finally {
      (
        document as Document & { execCommand?: typeof document.execCommand }
      ).execCommand = originalExec;
    }
  });

  it('surfaces the tool_call activeForm as the working indicator', async () => {
    // Tool-call events drive the "Thinking … / Looking up workflow …"
    // strip while the agent runs read tools. The activeForm string is
    // taken from the event payload verbatim so prompt tuning shows
    // up immediately in the UI.
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('look it up');
    await fireStreamEvent({
      type: 'tool_call',
      tool: 'get_workflow_run',
      activeForm: 'Looking up workflow run',
    } as StreamEvent);

    expect(screen.getByText(/looking up workflow run/i)).toBeInTheDocument();
  });

  it('renders the error message when the agent emits an error event', async () => {
    // Error events come through the same NDJSON pipe as tool_call /
    // message_chunk and feed setError. The user sees them inline rather
    // than as a toast so the failure is anchored to the conversation.
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('boom');
    await fireStreamEvent({
      type: 'error',
      message: 'rate limit exceeded',
    } as StreamEvent);
    await finishStream();

    expect(screen.getByText(/rate limit exceeded/i)).toBeInTheDocument();
  });

  it('shows a "Copy failed" toast when navigator.clipboard.writeText rejects', async () => {
    // Real-world: the Clipboard API can reject under sandbox / focus
    // restrictions. The catch must surface a failure toast rather than
    // silently dropping the click.
    (navigator.clipboard.writeText as jest.Mock).mockRejectedValueOnce(
      new Error('permission denied'),
    );

    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('why?');
    await fireStreamEvent({
      type: 'done',
      message: 'It failed.',
      fix_prompt: 'paste me',
    } as StreamEvent);
    await finishStream();

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /copy diagnosis as a prompt/i }),
      );
      // Drain the rejected promise so the catch runs before assertions.
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.getByText(/copy failed: permission denied/i),
    ).toBeInTheDocument();
  });

  it('does not carry expanded prompts across a Clear-conversation reset', async () => {
    // Regression: expandedPrompts was a Set keyed by timeline index that
    // persisted across resets. After Clear, the next assistant turn at
    // index 0 (or 1) would render pre-expanded if the prior chat had
    // that index in the Set. handleClear must wipe the Set alongside
    // the timeline.
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('first');
    const prompt1 = 'first prompt content';
    await fireStreamEvent({
      type: 'done',
      message: 'first answer.',
      fix_prompt: prompt1,
    } as StreamEvent);
    await finishStream();

    // Expand the first chat's prompt so the Set has a known entry.
    fireEvent.click(
      screen.getByRole('button', { name: /show the generated prompt/i }),
    );
    expect(screen.getByText(prompt1)).toBeInTheDocument();

    // Clear conversation.
    fireEvent.click(
      screen.getByRole('button', { name: /clear conversation/i }),
    );

    // Start a new chat — same indices, different content.
    sendMessage('second');
    const prompt2 = 'second prompt content';
    await fireStreamEvent({
      type: 'done',
      message: 'second answer.',
      fix_prompt: prompt2,
    } as StreamEvent);
    await finishStream();

    // The banner is present (new assistant turn has fix_prompt) but the
    // expander state must NOT have leaked — the preview block is hidden
    // until the user explicitly toggles this turn's chevron.
    expect(
      screen.getByRole('button', { name: /show the generated prompt/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(prompt2)).not.toBeInTheDocument();
  });

  it('drafts initialMessage into the composer when an external trigger advances openSeq', async () => {
    // External triggers (FailedBuildSnackbar / BuildPagePromptLauncher)
    // open the drawer by bumping openSeq and passing a fresh
    // conversationKey plus an initialMessage. The drawer's wipe-and-seed
    // useEffect must run — clearing any prior timeline/expander state
    // and prefilling the composer so the user reviews the agent's first
    // turn before sending. Without this, an external open against a
    // drawer that was already mounted would either ignore the new seed
    // or send it silently.
    const { rerender } = render(<AssistantChatDrawer {...baseProps} />);
    rerender(
      <AssistantChatDrawer
        {...baseProps}
        openSeq={1}
        conversationKey="conv-a"
        initialMessage="Why did this fail?"
      />,
    );

    const composer = screen.getByPlaceholderText(
      /message portal assistant/i,
    ) as HTMLTextAreaElement;
    expect(composer.value).toBe('Why did this fail?');
  });

  it('auto-dismisses the copy toast after the snackbar timeout', async () => {
    // The success toast is intentionally non-persistent — it confirms
    // the click and disappears so the user can keep reading without
    // dismissing it. Snackbar's autoHideDuration drives the onClose
    // closure that wipes copyToast back to null; verify the toast is
    // gone after the configured 2.5s rather than relying on the user
    // to clear it.
    jest.useFakeTimers();
    try {
      render(<AssistantChatDrawer {...baseProps} />);
      sendMessage('why?');
      await fireStreamEvent({
        type: 'done',
        message: 'It failed.',
        fix_prompt: 'paste me',
      } as StreamEvent);
      await finishStream();

      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: /copy diagnosis as a prompt/i }),
        );
        await Promise.resolve();
      });
      expect(
        screen.getByText(/copied — paste into your AI coding assistant/i),
      ).toBeInTheDocument();

      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(
        screen.queryByText(/copied — paste into your AI coding assistant/i),
      ).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('AssistantChatDrawer scope plumbing', () => {
  it('forwards pin.repoUrl into scope.repoUrl on the streamChat request', async () => {
    // The agent's BUILD-FAILURE prompt expects scope.repo_url to be
    // present so it can include `Repo: <url>` in the generated
    // fix_prompt. The drawer's scope-memo is the wire-side proof that
    // pin.repoUrl actually reaches the backend.
    render(
      <AssistantChatDrawer
        {...baseProps}
        pin={{
          kind: 'workflow_run',
          namespace: 'shop',
          component: 'svc-a',
          runName: 'svc-a-build-1',
          runStatus: 'Failed',
          caseType: 'build_failure',
          repoUrl: 'https://github.com/foo/svc-a',
        }}
      />,
    );
    sendMessage('why did this fail?');

    expect(holder.streamChat).toHaveBeenCalledTimes(1);
    expect(holder.lastRequest?.scope).toMatchObject({
      namespace: 'shop',
      component: 'svc-a',
      runName: 'svc-a-build-1',
      caseType: 'build_failure',
      repoUrl: 'https://github.com/foo/svc-a',
    });
  });
});

describe('AssistantChatDrawer check_authoring welcome', () => {
  const editScope = {
    caseType: 'check_authoring' as const,
    checkId: 'abc-123',
    checkName: 'Require at least 2 approving reviews',
    checkDescription: 'Fails if fewer than 2 approving reviews are required',
    currentRule: JSON.stringify({
      all: [
        {
          fact: 'githubRequiredApprovingReviewCount',
          operator: 'greaterThanInclusive',
          value: 2,
        },
      ],
    }),
    availableFactRetrievers: [
      {
        id: 'githubRepositoryFactRetriever',
        facts: [
          {
            name: 'githubRequiredApprovingReviewCount',
            type: 'integer',
            description: 'Approving reviews required: on the default branch',
          },
        ],
      },
    ],
  };

  it('opens a new check chat with a welcome card instead of the generic chips', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    pickLevel();

    const card = await screen.findByRole('group', {
      name: 'I can help you write checks',
    });
    expect(
      within(card).getByText(/Scorecards checks are rules every component/),
    ).toBeInTheDocument();
    expect(within(card).getByText('What I can do')).toBeInTheDocument();
    expect(within(card).getByText('Choose any, then Send')).toBeInTheDocument();
    // The same starting questions every time for the level picked.
    for (const question of [
      'What security checks can I create?',
      'Show me how to write a check using available facts',
    ]) {
      expect(
        within(card).getByRole('checkbox', { name: question }),
      ).toBeEnabled();
    }
    // One place to type: the drawer's box, not one in the card.
    expect(within(card).queryByRole('textbox')).toBeNull();
    expect(
      within(card).getByRole('button', { name: 'Type your own' }),
    ).toBeEnabled();
    expect(screen.queryByText('List my components')).not.toBeInTheDocument();
  });

  it('opens "Edit with AI" with an intro to the check and questions about changing it', async () => {
    render(<AssistantChatDrawer {...baseProps} scopeOverrides={editScope} />);
    pickLevel();

    const card = await screen.findByRole('group', { name: 'Edit this check' });
    expect(
      within(card).getByText('Require at least 2 approving reviews'),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        /^Fails if fewer than 2 approving reviews are required\. I'll show you any change before it's saved\./,
      ),
    ).toBeInTheDocument();
    expect(within(card).getByText('Current rule')).toBeInTheDocument();
    expect(
      within(card).getByText('Approving reviews required'),
    ).toBeInTheDocument();
    expect(within(card).getByText('2 or more')).toBeInTheDocument();
    for (const question of [
      'Explain what this check tests',
      'Make this check stricter or add a condition',
      'Suggest ways to improve this check',
    ]) {
      expect(
        within(card).getByRole('checkbox', { name: question }),
      ).toBeInTheDocument();
    }
    expect(within(card).getAllByRole('checkbox')).toHaveLength(3);
    expect(
      within(card).getByRole('button', { name: 'Type your own' }),
    ).toBeEnabled();
    expect(
      within(card).queryByText('Help me write a security check'),
    ).not.toBeInTheDocument();
  });

  it('sends the ticked questions and what is typed with one Send, then turns the welcome off', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    pickLevel();

    const card = await screen.findByRole('group', {
      name: 'I can help you write checks',
    });
    fireEvent.click(
      within(card).getByRole('checkbox', {
        name: 'What security checks can I create?',
      }),
    );
    fireEvent.click(
      within(card).getByRole('checkbox', {
        name: 'Show me how to write a check using available facts',
      }),
    );
    // Ticked, not sent: shown above the message box, and nothing copied in.
    expect(holder.streamChat).not.toHaveBeenCalled();
    const ticked = screen.getByRole('list', { name: 'Suggestions to send' });
    expect(within(ticked).getAllByRole('listitem')).toHaveLength(2);
    const box = screen.getByPlaceholderText(
      'Add your own requirements (optional), then Send',
    ) as HTMLTextAreaElement;
    expect(box.value).toBe('');
    expect(
      within(card).getByRole('checkbox', {
        name: 'What security checks can I create?',
      }),
    ).toHaveAttribute('aria-checked', 'true');

    // Untick one from the box, then send the other with what is typed.
    fireEvent.click(
      within(card).getByRole('checkbox', {
        name: 'What security checks can I create?',
      }),
    );
    fireEvent.change(box, { target: { value: 'About code access.' } });
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' });
    });

    expect(holder.lastRequest?.messages).toEqual([
      {
        role: 'user',
        content:
          'Show me how to write a check using available facts. About code access',
      },
    ]);
    expect(holder.lastRequest?.scope?.caseType).toBe('check_authoring');
    expect(
      screen.queryByRole('list', { name: 'Suggestions to send' }),
    ).toBeNull();
    await fireStreamEvent({
      type: 'done',
      message: 'GitHub repository facts.',
    } as StreamEvent);
    await finishStream();

    expect(
      within(card).getByRole('checkbox', {
        name: 'Show me how to write a check using available facts',
      }),
    ).toBeDisabled();
    expect(
      within(card).getByRole('button', { name: 'Type your own' }),
    ).toBeDisabled();
  });

  it('sends one ticked suggestion with Send alone', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    pickLevel();

    const card = await screen.findByRole('group', {
      name: 'I can help you write checks',
    });
    fireEvent.click(
      within(card).getByRole('checkbox', {
        name: 'Show me how to write a check using available facts',
      }),
    );
    const box = screen.getByPlaceholderText(
      'Add your own requirements (optional), then Send',
    );
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' });
    });

    expect(holder.lastRequest?.messages).toEqual([
      {
        role: 'user',
        content: 'Show me how to write a check using available facts',
      },
    ]);
  });

  it('points "Type your own" to the message box, with a hint, and sends from there', async () => {
    render(<AssistantChatDrawer {...baseProps} scopeOverrides={editScope} />);
    pickLevel();

    const card = await screen.findByRole('group', { name: 'Edit this check' });
    await act(async () => {
      fireEvent.click(
        within(card).getByRole('button', { name: 'Type your own' }),
      );
    });

    const composer = screen.getByPlaceholderText('Or describe your own change');
    expect(composer).toHaveFocus();
    fireEvent.change(composer, { target: { value: 'Make it 3' } });
    fireEvent.keyDown(composer, { key: 'Enter', code: 'Enter' });

    expect(holder.lastRequest?.messages).toEqual([
      { role: 'user', content: 'Make it 3' },
    ]);
    // The hint was for that answer only.
    expect(
      screen.getByPlaceholderText(/message portal assistant/i),
    ).toBeInTheDocument();
  });

  it('shows the welcome again, answerable, after Clear', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    pickLevel();
    sendMessage('hello');
    await fireStreamEvent({ type: 'done', message: 'Hi!' } as StreamEvent);
    await finishStream();

    fireEvent.click(screen.getByRole('button', { name: 'Clear conversation' }));

    // A new chat: the level is asked again.
    expect(
      screen.getByRole('group', { name: 'How would you like to work?' }),
    ).toBeInTheDocument();
    pickLevel();
    const card = await screen.findByRole('group', {
      name: 'I can help you write checks',
    });
    expect(
      within(card).getByRole('checkbox', {
        name: 'Show me how to write a check using available facts',
      }),
    ).toBeEnabled();
    expect(screen.queryByText('Hi!')).not.toBeInTheDocument();
  });

  it('keeps the generic chips when there is no case type', () => {
    render(<AssistantChatDrawer {...baseProps} />);

    expect(screen.getByText('List my components')).toBeInTheDocument();
    expect(
      screen.queryByText('Help me write a security check'),
    ).not.toBeInTheDocument();
  });
});

describe('AssistantChatDrawer check_authoring replies', () => {
  it('keeps the text around the rule in an edit-check reply (no "Name:" line)', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring', checkId: 'abc-123' }}
      />,
    );
    sendMessage('change visibility public to private and test on order-api');
    await fireStreamEvent({
      type: 'done',
      message: [
        '**Tested on** `component:default/order-api`',
        '- Dry-run result: **Failed**',
        '',
        '```json',
        '{"conditions":{"all":[{"fact":"githubVisibility","operator":"equal","value":"private"}]}}',
        '```',
        '',
        'Suggested related changes:',
        '- Name: `Repo must be public` → `Repo must be private`',
      ].join('\n'),
    } as StreamEvent);
    await finishStream();

    expect(screen.getByText(/Tested on/)).toBeInTheDocument();
    expect(screen.getByText(/"value": "private"/)).toBeInTheDocument();
    expect(screen.getByText('Suggested related changes')).toBeInTheDocument();
    expect(screen.getByText(/Repo must be private/)).toBeInTheDocument();
  });

  it('shows a copy button for a plain ``` rule and for each suggestion', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring', checkId: 'abc-123' }}
      />,
    );
    sendMessage('2');
    await fireStreamEvent({
      type: 'done',
      message: [
        'Edited rule:',
        '',
        '```',
        '{"conditions":{"all":[{"fact":"githubVisibility","operator":"notEqual","value":"public"}]}}',
        '```',
        '',
        'Suggested related changes:',
        "- Description: `Fails if the component's GitHub repository is not public` → `Fails if the component's GitHub repository is public`",
      ].join('\n'),
    } as StreamEvent);
    await finishStream();

    expect(screen.getByText('Edited rule:')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Copy rule' }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Copy suggested Description' }),
    );
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      "Fails if the component's GitHub repository is public",
    );
  });

  it('gives every suggested field a copy button, whatever bullet style the model used', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring', checkId: 'abc-123' }}
      />,
    );
    sendMessage('1');
    await fireStreamEvent({
      type: 'done',
      message: [
        'Edited rule:',
        '',
        '```json',
        '{"conditions":{"all":[{"fact":"githubRequiredApprovingReviewCount","operator":"greaterThanInclusive","value":2}]}}',
        '```',
        '',
        '**Suggested related changes:**',
        '- **Name:** `At least 1 approval` → `At least 2 approvals`',
        '2. Description: "Fails if fewer than 1 approving review is required" -> "Fails if fewer than 2 approving reviews are required"',
      ].join('\n'),
    } as StreamEvent);
    await finishStream();

    const copy = async (field: string) => {
      fireEvent.click(
        screen.getByRole('button', { name: `Copy suggested ${field}` }),
      );
      return (navigator.clipboard.writeText as jest.Mock).mock.calls.at(
        -1,
      )?.[0];
    };
    expect(await copy('Name')).toBe('At least 2 approvals');
    expect(await copy('Description')).toBe(
      'Fails if fewer than 2 approving reviews are required',
    );
    // The suggestion line must not also be read as the form's own Name
    // field — "Name:" shows once, in the suggestions block.
    expect(screen.getAllByText(/^Name:$/)).toHaveLength(1);
  });

  it('gives no copy button to a How to pass line', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring', checkId: 'abc-123' }}
      />,
    );
    sendMessage('yes');
    await fireStreamEvent({
      type: 'done',
      message: [
        'Edited rule:',
        '',
        '```json',
        '{"conditions":{"all":[{"fact":"githubRequiresPullRequest","operator":"equal","value":true}]}}',
        '```',
        '',
        'Suggested related changes:',
        "- How to pass (new): `Turn on 'Require a pull request before merging' in branch protection`",
      ].join('\n'),
    } as StreamEvent);
    await finishStream();

    expect(
      screen.queryByRole('button', { name: /Copy suggested/ }),
    ).not.toBeInTheDocument();
  });

  it('renders a "None" suggestion as plain text without a copy button', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring', checkId: 'abc-123' }}
      />,
    );
    sendMessage('2');
    await fireStreamEvent({
      type: 'done',
      message: [
        'Edited rule:',
        '',
        '```json',
        '{"conditions":{"all":[{"fact":"githubVisibility","operator":"equal","value":"private"}]}}',
        '```',
        '',
        'Suggested related changes:',
        '- None — the name and description still match the new rule.',
      ].join('\n'),
    } as StreamEvent);
    await finishStream();

    expect(screen.getByText(/- None — the name/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Copy suggested/ }),
    ).not.toBeInTheDocument();
  });

  it('adds the missing "conditions" wrapper to a bare rule', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    sendMessage('require branch protection');
    await fireStreamEvent({
      type: 'done',
      message: [
        '```json',
        '{"all":[{"fact":"githubDefaultBranchProtected","operator":"equal","value":true}]}',
        '```',
      ].join('\n'),
    } as StreamEvent);
    await finishStream();

    const rule = screen.getByText(/githubDefaultBranchProtected/);
    expect(JSON.parse(rule.textContent!)).toEqual({
      conditions: {
        all: [
          {
            fact: 'githubDefaultBranchProtected',
            operator: 'equal',
            value: true,
          },
        ],
      },
    });
  });
});

describe('AssistantChatDrawer confirm card', () => {
  // Past the test step (see "test first"), so it offers the save buttons.
  const card = {
    type: 'confirmation_required',
    test_skipped: true,
    token: 'signed-token',
    kind: 'update',
    check_id: 'c1',
    check_name: 'Default branch protection',
    status: 'draft',
    current_rule: '{}',
    new_rule: '{ "all": [] }',
    text_changes: [],
    valid: true,
    problems: [],
  } as StreamEvent;

  it('tells the page that opened it after a card saves a check', async () => {
    mockConfirmChange.mockResolvedValue({
      check_id: 'c1',
      status: 'draft',
      message: 'Saved as a draft.',
    });
    const onChecksChanged = jest.fn();
    render(
      <AssistantChatDrawer {...baseProps} onChecksChanged={onChecksChanged} />,
    );
    sendMessage('yes');
    await fireStreamEvent(card);
    await fireStreamEvent({
      type: 'done',
      message: 'Edited rule: …',
    } as StreamEvent);
    await finishStream();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    });

    expect(onChecksChanged).toHaveBeenCalledTimes(1);
  });

  it('shows the card under the reply it came with', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('yes');
    await fireStreamEvent(card);
    await fireStreamEvent({
      type: 'done',
      message: 'Edited rule: …',
    } as StreamEvent);
    await finishStream();

    expect(
      screen.getByRole('group', {
        name: 'Save check Default branch protection',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Save and publish' }),
    ).toBeInTheDocument();
  });

  it('shows no card on a reply without one', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('hello');
    await fireStreamEvent({ type: 'done', message: 'Hi!' } as StreamEvent);
    await finishStream();

    expect(screen.queryByRole('group', { name: /Save changes/ })).toBeNull();
  });
});

describe('AssistantChatDrawer after a save', () => {
  const rule = JSON.stringify({
    all: [{ fact: 'githubIsArchived', operator: 'equal', value: false }],
  });
  // ``ready``: past the test step, so the card offers the save buttons.
  const draft = (token: string, ready = true) =>
    ({
      type: 'confirmation_required',
      ...(ready ? { test_skipped: true } : {}),
      token,
      kind: 'create',
      check_name: 'Repo not archived',
      description: 'Fails if the repository is archived',
      fact_ids: ['githubRepositoryFactRetriever'],
      applies_to: ['component'],
      new_rule: rule,
      valid: true,
      problems: [],
    } as StreamEvent);

  async function draftTurn(text: string, token: string, ready = true) {
    sendMessage(text);
    await fireStreamEvent(draft(token, ready));
    await fireStreamEvent({
      type: 'done',
      message: 'Name: Repo not archived',
    } as StreamEvent);
    await finishStream();
  }

  async function pickAndTest(within_: HTMLElement) {
    await act(async () => {
      fireEvent.mouseDown(
        within(within_).getByRole('textbox', { name: 'Component to test on' }),
      );
    });
    const option = await screen.findByRole('option', { name: /order-api/ });
    await act(async () => {
      fireEvent.click(option);
    });
    await act(async () => {
      fireEvent.click(within(within_).getByRole('button', { name: 'Test' }));
    });
  }

  beforeEach(() => {
    mockConfirmChange.mockResolvedValue({
      check_id: 'new-1',
      status: 'draft',
      message: 'Saved as a draft.',
    });
  });

  it('confirms the save without offering a test, and carries on with the saved check', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    pickLevel();
    await draftTurn('Repos must not be archived', 't1');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    });

    const next = screen.getByRole('group', { name: 'Saved as a draft' });
    expect(within(next).getByText('Repo not archived')).toBeInTheDocument();
    expect(
      within(next).getByText(/doesn't change any scores until you publish/),
    ).toBeInTheDocument();
    // A test is offered before saving, not after.
    expect(
      screen.queryByRole('textbox', { name: 'Component to test on' }),
    ).toBeNull();
    expect(screen.queryByText(/try it on a component/i)).toBeNull();
    // The welcome stays the one the chat opened with.
    expect(
      screen.getByRole('group', { name: 'I can help you write checks' }),
    ).toBeInTheDocument();

    // The user can still ask for one.
    sendMessage('Test it on component:default/order-api');

    // The follow-up is never sent to the agent.
    expect(holder.lastRequest?.messages).toEqual([
      { role: 'user', content: 'Repos must not be archived' },
      { role: 'assistant', content: 'Name: Repo not archived' },
      { role: 'user', content: 'Test it on component:default/order-api' },
    ]);
    // The chat is now about the saved check, so the agent only tests it.
    expect(holder.lastRequest?.scope).toMatchObject({
      caseType: 'check_authoring',
      checkId: 'new-1',
      checkName: 'Repo not archived',
      checkDescription: 'Fails if the repository is archived',
      currentRule: rule,
      selectedFactIds: ['githubRepositoryFactRetriever'],
    });
  });

  it('tests a draft from its save card before it is saved', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    await draftTurn('Repos must not be archived', 't1', false);

    await pickAndTest(
      screen.getByRole('group', { name: 'Create check Repo not archived' }),
    );

    expect(holder.lastRequest?.messages.at(-1)).toEqual({
      role: 'user',
      content: 'Test it on component:default/order-api',
    });
    // Not saved: still a new check.
    expect(holder.lastRequest?.scope?.checkId).toBeUndefined();
  });

  it('turns an unsaved card off when a newer one arrives', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    await draftTurn('Repos must not be archived', 't1');
    await draftTurn('Test it on component:default/order-api', 't2');

    expect(
      screen.getAllByText('A newer version of this check is below.'),
    ).toHaveLength(1);
    expect(
      screen.getAllByRole('button', { name: 'Save as draft' }),
    ).toHaveLength(1);
  });

  it('offers only to save once the draft was tested', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    await draftTurn('Repos must not be archived', 't1', false);
    expect(screen.getByText(/Test it on a component/)).toBeInTheDocument();

    sendMessage('Test it on component:default/order-api');
    await fireStreamEvent({ ...draft('t2'), tested: true } as StreamEvent);
    await fireStreamEvent({
      type: 'done',
      message: 'It fails on order-api.',
    } as StreamEvent);
    await finishStream();

    // The tested card offers to save only; the earlier one is off.
    expect(screen.queryByText(/Test it on a component/)).toBeNull();
    expect(
      screen.getAllByRole('button', { name: 'Save as draft' }),
    ).toHaveLength(1);
    expect(
      screen.getByText('A newer version of this check is below.'),
    ).toBeInTheDocument();
  });

  it('starts over as a new check after Clear', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    await draftTurn('Repos must not be archived', 't1');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear conversation' }));
    sendMessage('Another check');

    expect(holder.lastRequest?.scope?.checkId).toBeUndefined();
    expect(
      screen.queryByRole('group', { name: 'Saved as a draft' }),
    ).not.toBeInTheDocument();
  });

  it('shows no follow-up when the save fails', async () => {
    mockConfirmChange.mockRejectedValue(new Error('Not allowed'));
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    await draftTurn('Repos must not be archived', 't1');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Not allowed');
    expect(
      screen.queryByRole('group', { name: 'Saved as a draft' }),
    ).not.toBeInTheDocument();
  });
});

describe('AssistantChatDrawer reply with a confirm card', () => {
  const rule = {
    all: [{ fact: 'githubIsArchived', operator: 'equal', value: false }],
  };
  const reply = `Edited rule:\n\n\`\`\`json\n${JSON.stringify(
    { conditions: rule },
    null,
    2,
  )}\n\`\`\`\n\nSuggested related changes:\n- Name: \`Old\` → \`New\`\n\nIf you provide the name of a component, I can test this check on it for you.`;

  async function chat(withCard: boolean) {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    sendMessage('yes');
    if (withCard) {
      await fireStreamEvent({
        type: 'confirmation_required',
        token: 't',
        kind: 'update',
        check_id: 'c1',
        check_name: 'Old',
        status: 'draft',
        current_rule: '{}',
        new_rule: JSON.stringify(rule),
        text_changes: [
          { field: 'name', label: 'Name', old: 'Old', new: 'New' },
        ],
        valid: true,
        problems: [],
      } as StreamEvent);
    }
    await fireStreamEvent({ type: 'done', message: reply } as StreamEvent);
    await finishStream();
  }

  it('shows the change once, in the card, and keeps the reply text', async () => {
    await chat(true);

    // Only the card's Copy rule — the reply's rule block is left out.
    expect(screen.getAllByRole('button', { name: 'Copy rule' })).toHaveLength(
      1,
    );
    expect(screen.queryByText('Suggested related changes')).toBeNull();
    expect(
      screen.getAllByText(/I can test this check on it for you/),
    ).toHaveLength(1);
    expect(screen.queryByText(/^Edited rule/)).toBeNull();
  });

  it('keeps the copyable rule and suggestions when there is no card', async () => {
    await chat(false);

    expect(screen.getAllByRole('button', { name: 'Copy rule' })).toHaveLength(
      1,
    );
    expect(screen.getByText('Suggested related changes')).toBeInTheDocument();
  });

  it('shows only the card when a new-check reply bolds its labels', async () => {
    const boldReply = [
      '**Name:** Repository must not be archived',
      '**Description:** Fails if the repository is archived',
      '**Suggested Fact Retriever:** githubRepositoryFactRetriever',
      '**Suggested Category:** Ownership',
      '**Suggested Maturity Tier:** Bronze',
      '**Rule (json-rules-engine conditions)**',
      '',
      '```json',
      JSON.stringify({ conditions: rule }, null, 2),
      '```',
    ].join('\n');
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    sendMessage('Fail if the repository is archived');
    await fireStreamEvent({
      type: 'confirmation_required',
      token: 't',
      kind: 'create',
      check_name: 'Repository must not be archived',
      new_rule: JSON.stringify(rule),
      valid: true,
      problems: [],
      description: 'Fails if the repository is archived',
      fact_ids: ['githubRepositoryFactRetriever'],
      category: 'Ownership',
      tier: 'Bronze',
      applies_to: ['Component'],
    } as StreamEvent);
    await fireStreamEvent({ type: 'done', message: boldReply } as StreamEvent);
    await finishStream();

    expect(screen.queryByText(/Suggested Category/)).toBeNull();
    expect(screen.queryByText(/json-rules-engine conditions/)).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Copy rule' })).toHaveLength(
      1,
    );
  });
});

describe('AssistantChatDrawer answer buttons', () => {
  // What the agent sends with a check edit question (src/agent/a2ui.py).
  const buttons = {
    type: 'a2ui',
    messages: [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'edit-question-1',
          catalogId: 'openchoreo.dev:portal-assistant/v1',
          components: [
            { id: 'root', component: 'Row', children: ['yes', 'no'] },
            {
              id: 'yes',
              component: 'Button',
              child: 'yes_label',
              variant: 'primary',
              action: { event: { name: 'confirm_edit', userMessage: 'yes' } },
            },
            { id: 'yes_label', component: 'Text', text: 'Yes, change it' },
            {
              id: 'no',
              component: 'Button',
              child: 'no_label',
              action: { event: { name: 'reject_edit', userMessage: 'no' } },
            },
            { id: 'no_label', component: 'Text', text: 'No' },
          ],
        },
      },
    ],
  } as StreamEvent;

  async function question() {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('make it 3');
    await fireStreamEvent(buttons);
    await fireStreamEvent({
      type: 'done',
      message: 'Shall I change it to that?',
    } as StreamEvent);
    await finishStream();
  }

  it('shows the buttons under the question', async () => {
    await question();

    expect(
      await screen.findByRole('button', { name: 'Yes, change it' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'No' })).toBeEnabled();
  });

  it('sends "yes" as the next message when Yes is clicked', async () => {
    await question();

    await act(async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Yes, change it' }),
      );
    });

    expect(holder.streamChat).toHaveBeenCalledTimes(2);
    expect(holder.lastRequest?.messages.at(-1)).toEqual({
      role: 'user',
      content: 'yes',
    });
  });

  it('can not answer the same question twice', async () => {
    await question();
    await act(async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Yes, change it' }),
      );
    });

    // A newer message follows the question, so its buttons are done.
    expect(
      screen.getByRole('button', { name: 'Yes, change it' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'No' })).toBeDisabled();
  });
});

describe('AssistantChatDrawer message card', () => {
  it('shows any other check authoring reply once, inside the card', async () => {
    const reply = messageCards.answer.createSurface.components[0]
      .text as string;
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('what does this check do?');
    await fireStreamEvent({
      type: 'a2ui',
      messages: [messageCards.answer],
    } as StreamEvent);
    await fireStreamEvent({ type: 'done', message: reply } as StreamEvent);
    await finishStream();

    const card = await screen.findByRole('group', { name: 'Reply' });
    const shown = screen.getAllByText(/This check passes when/);
    expect(shown).toHaveLength(1);
    expect(shown[0].closest('[role="group"]')).toBe(card);
  });
});

describe('AssistantChatDrawer change card', () => {
  it('shows the card in place of the reply text', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('make it 3');
    await fireStreamEvent({
      type: 'a2ui',
      messages: [changeCards.one],
    } as StreamEvent);
    await fireStreamEvent({
      type: 'done',
      message: [
        '**Current rule:** `githubRequiredApprovingReviewCount` `greaterThanInclusive` `2` — 2 or more',
        '',
        '**What I understood:** You want to raise the required approving reviews from 2 to 3.',
        '',
        '**Proposed rule:** `githubRequiredApprovingReviewCount` `greaterThanInclusive` `3` — 3 or more',
        '',
        'Shall I change it to that?',
      ].join('\n'),
    } as StreamEvent);
    await finishStream();

    const card = await screen.findByRole('group', { name: 'Proposed change' });
    // The sentence shows once, inside the card.
    expect(
      screen
        .getByText(
          'You want to raise the required approving reviews from 2 to 3.',
        )
        .closest('[role="group"]'),
    ).toBe(card);
    expect(screen.queryByText(/greaterThanInclusive/)).toBeNull();
    expect(screen.queryByText(/Shall I change it/)).toBeNull();
  });

  it('sends the full reply, not just the card, back to the agent', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('make it 3');
    await fireStreamEvent({
      type: 'a2ui',
      messages: [changeCards.one],
    } as StreamEvent);
    await fireStreamEvent({
      type: 'done',
      message: '**Proposed rule:** `a` `equal` `true`',
    } as StreamEvent);
    await finishStream();

    await act(async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Yes, change it' }),
      );
    });

    expect(holder.lastRequest?.messages.slice(-2)).toEqual([
      { role: 'assistant', content: '**Proposed rule:** `a` `equal` `true`' },
      { role: 'user', content: 'yes' },
    ]);
  });
});

describe('AssistantChatDrawer save card', () => {
  it('shows the A2UI save card once, in place of the confirm card, and saves with it', async () => {
    mockConfirmChange.mockResolvedValue({
      check_id: 'c1',
      status: 'published',
      message: 'Saved and kept published.',
    });
    const onChecksChanged = jest.fn();
    render(
      <AssistantChatDrawer {...baseProps} onChecksChanged={onChecksChanged} />,
    );
    sendMessage('yes');
    // Past the test step, so it offers the save buttons.
    const surface = JSON.parse(JSON.stringify(saveCards.edit));
    const card = surface.createSurface.components[0].card as Record<
      string,
      unknown
    >;
    card.test_skipped = true;
    await fireStreamEvent({
      type: 'confirmation_required',
      ...card,
    } as StreamEvent);
    await fireStreamEvent({
      type: 'a2ui',
      messages: [surface],
    } as StreamEvent);
    await fireStreamEvent({
      type: 'done',
      message: 'Edited rule: …',
    } as StreamEvent);
    await finishStream();

    const groups = await screen.findAllByRole('group', { name: /^Save check/ });
    expect(groups).toHaveLength(1);
    expect(screen.getByText('Change')).toBeInTheDocument();
    // The card shows the change: the reply's text isn't repeated above it.
    expect(screen.queryByText('Edited rule: …')).toBeNull();

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Save and keep published' }),
      );
    });

    expect(mockConfirmChange).toHaveBeenCalledWith(
      'signed-token',
      'published',
      true,
    );
    expect(onChecksChanged).toHaveBeenCalledTimes(1);
  });
});

describe('AssistantChatDrawer live progress', () => {
  const progressCard = () =>
    screen.queryByRole('status', { name: 'Working on it' });

  it('shows each step of a check authoring turn instead of the Thinking line', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    sendMessage('repos must be private');
    for (const [tool, activeForm] of [
      ['validate_check', 'Checking the rule'],
      ['validate_check', 'Checking the rule'],
      ['write_reply', 'Writing the reply'],
    ]) {
      await fireStreamEvent({ type: 'tool_call', tool, activeForm });
    }

    const [checked, writing] = within(progressCard()!).getAllByRole('listitem');
    expect(within(checked).getByText('Checking the rule')).toBeInTheDocument();
    expect(within(writing).getByText('Writing the reply')).toBeInTheDocument();
    expect(within(progressCard()!).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('Thinking')).toBeNull();
  });

  it('shows a dry-run result as soon as it comes back', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    sendMessage('test it on order-api');
    await fireStreamEvent({
      type: 'dry_run_result',
      status: 'failed',
      title: 'order-api',
      summary: "order-api doesn't meet this rule.",
      sections: [],
    });

    expect(
      within(progressCard()!).getByText('Test on order-api'),
    ).toBeInTheDocument();
  });

  it('takes the card away when the reply arrives', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    sendMessage('repos must be private');
    expect(progressCard()).toBeInTheDocument();

    await fireStreamEvent({ type: 'done', message: 'Here is the check.' });
    await finishStream();

    expect(progressCard()).toBeNull();
  });

  it('keeps the Thinking line for other chats', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('why did the build fail?');

    expect(screen.getByText('Thinking')).toBeInTheDocument();
    expect(progressCard()).toBeNull();
  });
});

describe('AssistantChatDrawer hand-off from the live progress card', () => {
  const allowMotion = (allowed: boolean) =>
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: allowed && query.includes('no-preference'),
      }),
    });

  const startTurn = async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    sendMessage('repos must be private');
    await fireStreamEvent({
      type: 'tool_call',
      tool: 'validate_check',
      activeForm: 'Checking the rule',
    });
  };

  const wait = async (ms: number) => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
    });
  };

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: undefined,
    });
  });

  it('shows every step done, then lets the reply take the card’s place', async () => {
    allowMotion(true);
    await startTurn();

    await fireStreamEvent({ type: 'done', message: 'Here is the check.' });
    const card = screen.getByRole('status', { name: 'Ready' });
    expect(within(card).queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText('Here is the check.')).toBeNull();

    await wait(300);
    expect(screen.getByText('Here is the check.')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Ready' })).toBeInTheDocument();

    await wait(280);
    await finishStream();
    expect(screen.queryByRole('status', { name: 'Ready' })).toBeNull();
    expect(screen.getByText('Here is the check.')).toBeInTheDocument();
  });

  it('keeps the composer off until the reply has taken the card’s place', async () => {
    allowMotion(true);
    await startTurn();

    await fireStreamEvent({ type: 'done', message: 'Here is the check.' });
    await finishStream();
    expect(
      screen.getByPlaceholderText(/message portal assistant/i),
    ).toBeDisabled();

    await wait(300);
    expect(
      screen.getByPlaceholderText(/message portal assistant/i),
    ).toBeDisabled();
    await wait(280);
    expect(
      screen.getByPlaceholderText(/message portal assistant/i),
    ).toBeEnabled();
  });

  it('swaps at once when the browser asks for less motion', async () => {
    allowMotion(false);
    await startTurn();

    await fireStreamEvent({ type: 'done', message: 'Here is the check.' });

    expect(screen.getByText('Here is the check.')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Ready' })).toBeNull();
  });

  it('takes the card away at once on an error', async () => {
    allowMotion(true);
    await startTurn();

    await fireStreamEvent({ type: 'error', message: 'The agent failed.' });

    expect(screen.getByText('The agent failed.')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Working on it' })).toBeNull();
  });
});

describe('AssistantChatDrawer welcome written by the assistant', () => {
  const withWelcome = mockApi as unknown as {
    streamWelcome?: jest.Mock;
  };

  afterEach(() => {
    delete withWelcome.streamWelcome;
  });

  it('shows "Getting ready", never the built-in welcome, until the assistant’s own arrives', async () => {
    withWelcome.streamWelcome = jest
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue([replyCards.answer]);
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    await screen.findByRole('group', { name: 'How would you like to work?' });
    pickLevel();

    expect(
      screen.getByRole('status', { name: 'Getting ready' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'I can help you write checks' }),
    ).toBeNull();
    expect(
      await screen.findByRole('group', { name: 'What this check does' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Getting ready' })).toBeNull();
    // Once for the opening that asks the level, once for the welcome.
    expect(withWelcome.streamWelcome).toHaveBeenCalledTimes(2);
    expect(withWelcome.streamWelcome.mock.calls[1][0]).toMatchObject({
      caseType: 'check_authoring',
      experience: 'intermediate',
    });
    // Not part of the chat.
    expect(holder.streamChat).not.toHaveBeenCalled();
  });

  it('shows the built-in welcome only when the assistant sends none', async () => {
    withWelcome.streamWelcome = jest.fn().mockResolvedValue(undefined);
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    await screen.findByRole('group', { name: 'How would you like to work?' });
    pickLevel();

    expect(
      await screen.findByRole('group', { name: 'I can help you write checks' }),
    ).toBeInTheDocument();
  });

  it('asks for no welcome in other chats, or while the drawer is closed', () => {
    withWelcome.streamWelcome = jest.fn().mockResolvedValue(undefined);
    const { unmount } = render(<AssistantChatDrawer {...baseProps} />);
    unmount();
    render(
      <AssistantChatDrawer
        {...baseProps}
        open={false}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );

    expect(withWelcome.streamWelcome).not.toHaveBeenCalled();
  });
});

describe('AssistantChatDrawer experience level', () => {
  const withWelcome = mockApi as unknown as {
    streamWelcome?: jest.Mock;
  };

  afterEach(() => {
    delete withWelcome.streamWelcome;
  });

  it('asks a new check chat how the user wants to work before the welcome', async () => {
    withWelcome.streamWelcome = jest.fn().mockResolvedValue(undefined);
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );

    // While the assistant writes: "Getting ready", no built-in words and
    // none of the general chat's suggestions.
    expect(
      screen.getByRole('status', { name: 'Getting ready' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Setting up your check assistant'),
    ).toBeInTheDocument();
    expect(screen.queryByText('List my components')).toBeNull();
    // It sent none: the built-in words, then.
    const picker = await screen.findByRole('group', {
      name: 'How would you like to work?',
    });
    expect(
      screen.queryByRole('group', { name: 'I can help you write checks' }),
    ).toBeNull();
    // The opening that asks for the level: no level in the scope yet.
    await waitFor(() =>
      expect(withWelcome.streamWelcome).toHaveBeenCalledTimes(1),
    );
    expect(withWelcome.streamWelcome.mock.calls[0][0]).not.toHaveProperty(
      'experience',
    );

    fireEvent.click(within(picker).getByText('New to checks'));

    expect(
      screen.queryByRole('group', { name: 'How would you like to work?' }),
    ).toBeNull();
    expect(
      await screen.findByRole('group', { name: 'I can help you write checks' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(withWelcome.streamWelcome).toHaveBeenCalledTimes(2),
    );
    expect(withWelcome.streamWelcome.mock.calls[1][0]).toMatchObject({
      experience: 'beginner',
    });
  });

  it('shows the assistant’s own words on the level picker', async () => {
    withWelcome.streamWelcome = jest.fn().mockResolvedValue([
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'reply-levels',
          catalogId: 'openchoreo.dev:portal-assistant/v1',
          components: [
            {
              id: 'root',
              component: 'ReplyCard',
              title: 'Let’s build a check',
              summary:
                'Tell me a rule; I’ll make it a check. How shall we work?',
              sections: ['levels'],
              choices: [],
              answer: [],
            },
            {
              id: 'levels',
              component: 'ReplySection',
              label: 'Ways to work',
              lines: ['level_0', 'level_1', 'level_2'],
            },
            {
              id: 'level_0',
              component: 'ReplyLine',
              label: 'New to checks',
              value: 'Walk me through it, with examples',
            },
            {
              id: 'level_1',
              component: 'ReplyLine',
              label: 'I know what I want',
              value: '',
            },
            {
              id: 'level_2',
              component: 'ReplyLine',
              label: 'Expert',
              value: 'Keep it short, I name the facts',
            },
          ],
        },
      },
    ]);
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );

    const picker = await screen.findByRole('group', {
      name: 'Let’s build a check',
    });
    expect(
      within(picker).getByText(
        'Tell me a rule; I’ll make it a check. How shall we work?',
      ),
    ).toBeInTheDocument();
    expect(
      within(picker).getByText('Keep it short, I name the facts'),
    ).toBeInTheDocument();
    // A level it left out keeps the built-in words.
    expect(
      within(picker).getByText("I'll describe the rule in plain words."),
    ).toBeInTheDocument();

    fireEvent.click(within(picker).getByText('Expert'));
    expect(withWelcome.streamWelcome.mock.calls[1][0]).toMatchObject({
      experience: 'expert',
    });
  });

  it('asks again when the drawer is opened for a new chat', () => {
    const { rerender } = render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    pickLevel('Expert');
    rerender(
      <AssistantChatDrawer
        {...baseProps}
        open={false}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    rerender(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );

    expect(
      screen.getByRole('group', { name: 'How would you like to work?' }),
    ).toBeInTheDocument();
  });

  it('sends the level with every turn, with no level menu in the header', async () => {
    render(
      <AssistantChatDrawer
        {...baseProps}
        scopeOverrides={{ caseType: 'check_authoring' }}
      />,
    );
    pickLevel();

    expect(
      screen.queryByRole('group', { name: 'How would you like to work?' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /^Experience:/ })).toBeNull();

    sendMessage('Repos must be private');
    await waitFor(() => expect(holder.streamChat).toHaveBeenCalled());
    expect(holder.lastRequest?.scope).toMatchObject({
      experience: 'intermediate',
    });
  });

  it('leaves other chats alone', async () => {
    render(<AssistantChatDrawer {...baseProps} />);

    expect(
      screen.queryByRole('group', { name: 'How would you like to work?' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /^Experience:/ })).toBeNull();
    sendMessage('Why did my build fail?');
    await waitFor(() => expect(holder.streamChat).toHaveBeenCalled());
    expect(holder.lastRequest?.scope).not.toHaveProperty('experience');
  });
});

describe('AssistantChatDrawer save card, test first', () => {
  it('offers the test or Skip first, and the save buttons with the next card', async () => {
    render(<AssistantChatDrawer {...baseProps} />);
    sendMessage('yes');
    const { createSurface } = saveCards.edit;
    const card = createSurface.components[0].card as Record<string, unknown>;
    await fireStreamEvent({
      type: 'confirmation_required',
      ...card,
    } as StreamEvent);
    await fireStreamEvent({
      type: 'a2ui',
      messages: [saveCards.edit],
    } as StreamEvent);
    await fireStreamEvent({
      type: 'done',
      message: 'Edited rule: …',
    } as StreamEvent);
    await finishStream();

    expect(
      screen.getByText(
        'Test it on a component first, to see whether it passes.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Save and keep published' }),
    ).toBeNull();
    expect(
      screen.getByText('Save as draft and Save and publish come next.'),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Skip the test' }));
    });

    expect(holder.lastRequest?.messages.at(-1)).toEqual({
      role: 'user',
      content: 'Skip the test',
    });
  });
});
