import { act, fireEvent, render, screen } from '@testing-library/react';
import type {
  ConfirmationRequired,
  ConfirmResult,
} from '../../api/PortalAssistantApi';
import { ConfirmCard } from './ConfirmCard';

// Hoisted spy — see InvestigateLogButton.test.tsx for the rationale.
const holder: { confirmChange: jest.Mock } = { confirmChange: jest.fn() };

jest.mock('@backstage/core-plugin-api', () => ({
  createApiRef: (config: { id: string }) => ({ id: config.id }),
  useApi: () => ({
    confirmChange: (...args: unknown[]) => holder.confirmChange(...args),
  }),
}));

const newRule = {
  all: [
    { fact: 'githubDefaultBranchProtected', operator: 'equal', value: true },
    {
      fact: 'githubRequiredApprovingReviewCount',
      operator: 'greaterThanInclusive',
      value: 2,
    },
  ],
};

const edit: ConfirmationRequired = {
  type: 'confirmation_required',
  token: 'signed-token',
  kind: 'update',
  check_id: 'c1',
  check_name: 'Default branch protection',
  status: 'draft',
  current_rule: JSON.stringify(
    {
      all: [
        {
          fact: 'githubDefaultBranchProtected',
          operator: 'equal',
          value: true,
        },
      ],
    },
    null,
    2,
  ),
  new_rule: JSON.stringify(newRule, null, 2),
  text_changes: [
    {
      field: 'name',
      label: 'Name',
      old: 'Default branch protection',
      new: 'At least 2 approvals',
    },
  ],
  valid: true,
  problems: [],
};

const newCheck: ConfirmationRequired = {
  type: 'confirmation_required',
  token: 'signed-token',
  kind: 'create',
  check_name: 'Repo not archived',
  description: 'Fails if the repository is archived',
  fact_ids: ['githubRepositoryFactRetriever'],
  category: 'Reliability',
  tier: 'Bronze',
  new_rule: JSON.stringify({
    all: [{ fact: 'githubIsArchived', operator: 'equal', value: false }],
  }),
  valid: true,
  problems: [],
};

const saved = (overrides: Partial<ConfirmResult> = {}): ConfirmResult => ({
  check_id: 'c1',
  status: 'published',
  message: 'Saved and published.',
  ...overrides,
});

const actionButtons = () =>
  screen
    .getAllByRole('button')
    .map(button => button.textContent)
    .filter(text => text);

async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

beforeEach(() => {
  holder.confirmChange = jest.fn().mockResolvedValue(saved());
});

describe('ConfirmCard', () => {
  it('shows an edit compactly: name, status, rule, text changes', () => {
    render(<ConfirmCard card={edit} />);

    expect(screen.getByText('Default branch protection')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    // Conditions read as lines, not raw JSON.
    expect(screen.getByText('All of:')).toBeInTheDocument();
    expect(
      screen.getByText('githubRequiredApprovingReviewCount ≥ 2'),
    ).toBeInTheDocument();
    // A rename shows only the new name: the header has the current one.
    expect(screen.getByText('At least 2 approvals')).toBeInTheDocument();
    expect(screen.getAllByText('Default branch protection')).toHaveLength(1);
    expect(screen.getByText('Rule is valid')).toBeInTheDocument();
    expect(actionButtons()).toEqual([
      'Save as draft',
      'Save and publish',
      'Cancel',
    ]);
    expect(
      screen.getByText("Publishing changes every entity's score at once."),
    ).toBeInTheDocument();
  });

  it('saves with the chosen status and the suggested texts', async () => {
    const onSaved = jest.fn();
    render(<ConfirmCard card={edit} onSaved={onSaved} />);

    await click('Save and publish');

    expect(holder.confirmChange).toHaveBeenCalledWith(
      'signed-token',
      'published',
      true,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved and published.',
    );
    expect(onSaved).toHaveBeenCalledWith(saved());
    // One save per card.
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
  });

  it('leaves the texts as they are when the box is unticked', async () => {
    render(<ConfirmCard card={edit} />);

    fireEvent.click(screen.getByRole('checkbox'));
    await click('Save as draft');

    expect(holder.confirmChange).toHaveBeenCalledWith(
      'signed-token',
      'draft',
      false,
    );
  });

  it('offers keep-published or unpublish for a published check', () => {
    render(<ConfirmCard card={{ ...edit, status: 'published' }} />);

    expect(screen.getByText('Published')).toBeInTheDocument();
    expect(actionButtons()).toEqual([
      'Save and keep published',
      'Save as draft (unpublish)',
      'Cancel',
    ]);
    expect(
      screen.getByText(
        "This check is published: saving changes every entity's score at once.",
      ),
    ).toBeInTheDocument();
  });

  it('shows the kinds a new check applies to', () => {
    render(<ConfirmCard card={{ ...newCheck, applies_to: ['component'] }} />);

    expect(screen.getByText('Applies to: Component')).toBeInTheDocument();
  });

  it('shows a new check with its description, retriever, category and tier', () => {
    render(<ConfirmCard card={newCheck} />);

    expect(screen.getByText('Repo not archived')).toBeInTheDocument();
    expect(screen.getByText('New check')).toBeInTheDocument();
    expect(
      screen.getByText('Fails if the repository is archived'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'githubRepositoryFactRetriever · Reliability · Bronze tier',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('githubIsArchived = false')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(actionButtons()).toEqual([
      'Save as draft',
      'Save and publish',
      'Cancel',
    ]);
  });

  it('shows a nested rule as JSON', () => {
    const nested = JSON.stringify({
      all: [{ any: [{ fact: 'a', operator: 'equal', value: 1 }] }],
    });
    render(<ConfirmCard card={{ ...newCheck, new_rule: nested }} />);

    expect(screen.getByText(nested)).toBeInTheDocument();
  });

  it('copies the rule in the form the Rule field takes', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    render(<ConfirmCard card={edit} />);

    await click('Copy rule');

    expect(JSON.parse(writeText.mock.calls[0][0])).toEqual({
      conditions: newRule,
    });
  });

  it('shows the problems and no save buttons for an invalid rule', () => {
    render(
      <ConfirmCard
        card={{
          ...edit,
          valid: false,
          problems: ['No registered fact retriever provides a fact named x.'],
        }}
      />,
    );

    expect(screen.getByText(/can't be saved yet/)).toBeInTheDocument();
    expect(
      screen.getByText(/No registered fact retriever provides a fact named x/),
    ).toBeInTheDocument();
    expect(actionButtons()).toEqual(['Dismiss']);
  });

  it('says plainly when the save worked but publishing did not', async () => {
    holder.confirmChange.mockResolvedValue(
      saved({
        status: 'draft',
        message: 'Saved as a draft, but publishing failed: not allowed.',
      }),
    );
    render(<ConfirmCard card={edit} />);

    await click('Save and publish');

    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved as a draft, but publishing failed: not allowed.',
    );
  });

  it('shows the reason when nothing was saved', async () => {
    holder.confirmChange.mockRejectedValue(
      new Error('This confirmation expired. Ask the assistant again.'),
    );
    render(<ConfirmCard card={edit} />);

    await click('Save as draft');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This confirmation expired. Ask the assistant again.',
    );
  });

  it('locks the buttons while saving', async () => {
    holder.confirmChange.mockReturnValue(new Promise(() => {}));
    render(<ConfirmCard card={edit} />);

    await click('Save as draft');

    expect(screen.getByText('Saving…')).toBeInTheDocument();
    for (const name of ['Save as draft', 'Save and publish', 'Cancel']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
  });

  it('shows number warnings above the buttons without blocking them', async () => {
    const warning =
      'The rule uses 1, but the suggested Name and suggested How to pass say 2.';
    render(<ConfirmCard card={{ ...edit, warnings: [warning] }} />);

    expect(
      screen.getByRole('note', { name: 'Check before saving' }),
    ).toHaveTextContent(warning);
    await click('Save as draft');
    expect(holder.confirmChange).toHaveBeenCalled();
  });

  it('shows no warning block when there are none', () => {
    render(<ConfirmCard card={edit} />);

    expect(screen.queryByRole('note')).toBeNull();
  });

  it('saves nothing on cancel', async () => {
    render(<ConfirmCard card={edit} />);

    await click('Cancel');

    expect(holder.confirmChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Not saved/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
  });
});
