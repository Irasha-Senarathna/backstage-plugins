import type { ConfirmResult } from '../../api/PortalAssistantApi';
import { createContext, type ReactNode } from 'react';

/** True when the surface's buttons must not be clicked (an old question). */
export const AgentUiDisabled = createContext(false);

/** Called after a save card saved a check, e.g. to refresh a check list. */
export const AgentUiSaved = createContext<
  ((result: ConfirmResult) => void) | undefined
>(undefined);

/**
 * Renders a reply's Markdown. The drawer passes its own renderer, so the
 * cards show text exactly like the rest of the chat; without one the text
 * is shown as it is.
 */
export const AgentUiMarkdown = createContext<
  ((text: string) => ReactNode) | undefined
>(undefined);
