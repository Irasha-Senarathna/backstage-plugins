import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { configApiRef } from '@backstage/core-plugin-api';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import {
  checkAuthoringAssistantApiRef,
  type CheckAuthoringAssistantApi,
} from '../../api/CheckAuthoringAssistantApi';
import { dynamicChecksApiRef } from '../../api/DynamicChecksApi';
import type { DynamicCheck } from '../../api/types';
import { useCheckPermissions } from '../useCheckPermissions';
import { CheckPolicyTable } from './CheckPolicyTable';

jest.mock('../useCheckPermissions', () => ({
  ...jest.requireActual('../useCheckPermissions'),
  useCheckPermissions: jest.fn(),
}));
const useCheckPermissionsMock = useCheckPermissions as jest.MockedFunction<
  typeof useCheckPermissions
>;

const check: DynamicCheck = {
  id: 'c1',
  type: 'json-rules-engine',
  name: 'Default branch protection with pull requests',
  description: "Fails if the repository's default branch is not protected.",
  factIds: ['githubRepositoryFactRetriever'],
  metadata: { category: 'Metadata', rank: 1 },
  rule: { conditions: { all: [] } },
  status: 'published',
};

const dynamicChecksApi = {
  listChecks: jest.fn(async () => [check]),
  listFactSchemas: jest.fn(async () => []),
};

// Records what the table passes, so the tests don't depend on the assistant.
const RowButton = jest.fn(
  (props: { check: DynamicCheck; disabled: boolean }) => (
    <button
      type="button"
      aria-label={`Edit check ${props.check.name} with AI`}
      disabled={props.disabled}
    />
  ),
);

function renderTable(assistant?: CheckAuthoringAssistantApi) {
  const apis: any[] = [
    [dynamicChecksApiRef, dynamicChecksApi],
    [toastApiRef, { post: jest.fn() }],
    [configApiRef, mockApis.config()],
  ];
  if (assistant) apis.push([checkAuthoringAssistantApiRef, assistant]);
  return renderInTestApp(
    <TestApiProvider apis={apis as any}>
      <CheckPolicyTable />
    </TestApiProvider>,
  );
}

describe('CheckPolicyTable assistant row button', () => {
  beforeEach(() => {
    RowButton.mockClear();
    useCheckPermissionsMock.mockReturnValue({
      loading: false,
      canRead: true,
      canManage: true,
    });
  });

  it('shows the assistant row button between publish and edit', async () => {
    await renderTable({ LaunchButton: () => null, RowButton });

    const aiButton = await screen.findByRole('button', {
      name: `Edit check ${check.name} with AI`,
    });
    expect(aiButton).toBeEnabled();
    expect(RowButton).toHaveBeenCalledWith(
      expect.objectContaining({ check, disabled: false }),
      expect.anything(),
    );

    const rowButtons = screen
      .getAllByRole('button')
      .map(button => button.getAttribute('aria-label'))
      .filter(label => label?.includes(check.name));
    expect(rowButtons).toEqual([
      `Unpublish check ${check.name}`,
      `Edit check ${check.name} with AI`,
      `Edit check ${check.name}`,
      `Delete check ${check.name}`,
    ]);

    await userEvent.hover(aiButton.parentElement!);
    expect(await screen.findByText('Edit with AI')).toBeInTheDocument();
  });

  it('disables it for a user who may not manage checks', async () => {
    useCheckPermissionsMock.mockReturnValue({
      loading: false,
      canRead: true,
      canManage: false,
    });
    await renderTable({ LaunchButton: () => null, RowButton });

    expect(
      await screen.findByRole('button', {
        name: `Edit check ${check.name} with AI`,
      }),
    ).toBeDisabled();
  });

  it('reloads the checks after the assistant saves one', async () => {
    await renderTable({ LaunchButton: () => null, RowButton });
    await screen.findByRole('button', {
      name: `Edit check ${check.name} with AI`,
    });
    const before = dynamicChecksApi.listChecks.mock.calls.length;

    const { onChecksChanged } = RowButton.mock.calls[0][0] as unknown as {
      onChecksChanged: () => Promise<void>;
    };
    await act(async () => {
      await onChecksChanged();
    });

    expect(dynamicChecksApi.listChecks.mock.calls.length).toBe(before + 1);
  });

  it('renders nothing extra when the assistant has no row button', async () => {
    await renderTable({ LaunchButton: () => null });

    expect(
      await screen.findByRole('button', { name: `Edit check ${check.name}` }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /with AI/ }),
    ).not.toBeInTheDocument();
  });

  it('renders nothing extra without an assistant', async () => {
    await renderTable();

    expect(
      await screen.findByRole('button', { name: `Edit check ${check.name}` }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /with AI/ }),
    ).not.toBeInTheDocument();
  });
});
