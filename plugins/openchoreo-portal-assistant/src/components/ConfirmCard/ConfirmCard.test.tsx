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

const edit: ConfirmationRequired = {
  type: 'confirmation_required',
  token: 'signed-token',
  kind: 'update',
  check_id: 'c1',
  check_name: 'Default branch protection',
  status: 'draft',
  current_rule: '{ "all": [] }',
  new_rule: '{ "all": [ { "fact": "githubRequiredApprovals" } ] }',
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
  new_rule: '{ "all": [] }',
  valid: true,
  problems: [],
};

const saved = (overrides: Partial<ConfirmResult> = {}): ConfirmResult => ({
  check_id: 'c1',
  status: 'published',
  message: 'Saved and published.',
  ...overrides,
});

const buttonNames = () =>
  screen.getAllByRole('button').map(button => button.textContent);

async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

beforeEach(() => {
  holder.confirmChange = jest.fn().mockResolvedValue(saved());
});

describe('ConfirmCard', () => {
  it('shows an edit with its rule, text changes and save choices', () => {
    render(<ConfirmCard card={edit} />);

    expect(
      screen.getByText('Save changes to "Default branch protection"'),
    ).toBeInTheDocument();
    expect(screen.getByText('Now: Draft')).toBeInTheDocument();
    expect(screen.getByText(edit.new_rule)).toBeInTheDocument();
    expect(screen.getByText(/At least 2 approvals/)).toBeInTheDocument();
    expect(screen.getByText('Rule is valid')).toBeInTheDocument();
    expect(buttonNames()).toEqual([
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

    expect(buttonNames()).toEqual([
      'Save and keep published',
      'Save as draft (unpublish)',
      'Cancel',
    ]);
    expect(
      screen.getByText(
        "Saving changes this published check for every entity's score at once.",
      ),
    ).toBeInTheDocument();
  });

  it('shows a new check with its retriever, category and tier', () => {
    render(<ConfirmCard card={newCheck} />);

    expect(
      screen.getByText('Create check "Repo not archived"'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Fails if the repository is archived'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('githubRepositoryFactRetriever'),
    ).toBeInTheDocument();
    expect(screen.getByText('Reliability')).toBeInTheDocument();
    expect(screen.getByText('Bronze')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(buttonNames()).toEqual([
      'Save as draft',
      'Save and publish',
      'Cancel',
    ]);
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
    expect(buttonNames()).toEqual(['Dismiss']);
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
    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeDisabled();
    }
  });

  it('saves nothing on cancel', async () => {
    render(<ConfirmCard card={edit} />);

    await click('Cancel');

    expect(holder.confirmChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Not saved/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
