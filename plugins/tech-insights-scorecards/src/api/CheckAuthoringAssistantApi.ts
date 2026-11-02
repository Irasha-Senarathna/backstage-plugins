import type { ComponentType } from 'react';
import { createApiRef } from '@backstage/core-plugin-api';
import type { DynamicCheck, FactSchema } from './types';

/**
 * Optional slot for an AI assistant that helps write checks. When a host app
 * provides it, the check list shows `LaunchButton` next to "New check" and
 * in the edit dialog, and `RowButton` among each check's row actions;
 * otherwise nothing is rendered. Lets an assistant plugin plug in without
 * this plugin depending on it.
 */
export interface CheckAuthoringAssistantApi {
  /**
   * Rendered next to "New check" and when editing a check; receives the fact
   * schemas already loaded, plus the check being edited (absent for new checks).
   * `onChecksChanged` is called after the assistant saves a check.
   */
  LaunchButton: ComponentType<{
    factSchemas: FactSchema[];
    check?: DynamicCheck;
    onChecksChanged?: () => void;
  }>;
  /**
   * Optional icon button among a check's row actions, for editing that check
   * with the assistant. The table supplies the tooltip and disables it when
   * the user may not manage checks. `onChecksChanged` is called after the
   * assistant saves the check.
   */
  RowButton?: ComponentType<{
    factSchemas: FactSchema[];
    check: DynamicCheck;
    disabled: boolean;
    onChecksChanged?: () => void;
  }>;
}

export const checkAuthoringAssistantApiRef =
  createApiRef<CheckAuthoringAssistantApi>({
    id: 'plugin.tech-insights-scorecards.check-authoring-assistant',
  });
