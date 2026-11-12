import { useMemo, useRef } from 'react';
import Box from '@material-ui/core/Box';
import { A2uiSurface } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core/v1_0';
import { AgentUiDisabled, agentUiCatalog } from './catalog';

/**
 * Renders the A2UI messages the agent sent with a reply (an `a2ui` stream
 * event) under that reply. A button's `userMessage` goes to `onAction`,
 * which sends it as the user's next chat message — clicking "Yes" is the
 * same as typing "yes". Messages that A2UI rejects render nothing, so a
 * bad payload never breaks the chat.
 */
export const AgentUi = ({
  messages,
  disabled = false,
  onAction,
}: {
  messages: unknown[];
  /** Old questions and replies still loading can't be answered. */
  disabled?: boolean;
  onAction: (userMessage: string) => void;
}) => {
  // The processor is built once per payload; these keep its handler current.
  const latest = useRef({ disabled, onAction });
  latest.current = { disabled, onAction };

  const surfaces = useMemo(() => {
    try {
      const processor = new MessageProcessor([agentUiCatalog], action => {
        const text = action.userMessage;
        if (!latest.current.disabled && typeof text === 'string' && text) {
          latest.current.onAction(text);
        }
      });
      processor.processMessages(messages as any);
      return Array.from(processor.model.surfacesMap.values());
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn('Agent UI not shown: A2UI rejected the messages', e);
      return [];
    }
  }, [messages]);

  if (surfaces.length === 0) return null;
  return (
    <AgentUiDisabled.Provider value={disabled}>
      <Box mt={1} data-testid="agent-ui">
        {surfaces.map(surface => (
          <A2uiSurface key={surface.id} surface={surface as any} />
        ))}
      </Box>
    </AgentUiDisabled.Provider>
  );
};
