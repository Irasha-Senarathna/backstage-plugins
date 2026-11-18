import type { ConfirmResult } from '../../api/PortalAssistantApi';
import type { SavedCheck } from '../ConfirmCard/ConfirmCard';
import { createContext, type ReactNode } from 'react';

/** True when the surface's buttons must not be clicked (an old question). */
export const AgentUiDisabled = createContext(false);

/**
 * True when a newer save card came after this reply: its save card can't
 * be saved any more. Unlike AgentUiDisabled, a later test or question
 * leaves a save card usable.
 */
export const AgentUiSuperseded = createContext(false);

/** Called after a save card saved a check, e.g. to refresh a check list. */
export const AgentUiSaved = createContext<
  ((result: ConfirmResult, saved: SavedCheck) => void) | undefined
>(undefined);

/**
 * Renders a reply's Markdown. The drawer passes its own renderer, so the
 * cards show text exactly like the rest of the chat; without one the text
 * is shown as it is.
 */
export const AgentUiMarkdown = createContext<
  ((text: string) => ReactNode) | undefined
>(undefined);

/**
 * The drawer's one message box, for the cards of a check authoring chat, so
 * a card never needs its own text box or Send: `write` puts text in it
 * (what a card's value editors would send), `focus` moves the cursor there
 * with a hint for what to type, keeping what is already typed. A suggestion
 * is picked (`toggle`, one at a time) rather than sent: the box shows it
 * above what is typed (`picked`, by text) and its Send sends it with that. Without it
 * a card keeps its own box, and a suggestion is sent when clicked.
 */
export type AgentUiComposer = {
  write: (text: string) => void;
  focus: (hint?: string) => void;
  picked: string[];
  toggle: (text: string, label: string) => void;
};
export const AgentUiComposerContext = createContext<
  AgentUiComposer | undefined
>(undefined);
