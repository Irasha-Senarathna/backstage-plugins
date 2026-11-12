import { createContext, Fragment, useContext } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Typography from '@material-ui/core/Typography';
import {
  createComponentImplementation,
  type ReactComponentImplementation,
} from '@a2ui/react';
import { ButtonApi, Catalog, RowApi, TextApi } from '@a2ui/web_core/v1_0';

/**
 * The catalog the agent names on its surfaces (`createSurface.catalogId`):
 * A2UI's basic Row / Text / Button APIs, drawn with the portal's Material UI
 * components so they look like the rest of the drawer.
 */
export const AGENT_UI_CATALOG_ID = 'openchoreo.dev:portal-assistant/v1';

/** True when the surface's buttons must not be clicked (an old question). */
export const AgentUiDisabled = createContext(false);

const Row = createComponentImplementation(RowApi, ({ props, buildChild }) => (
  <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}>
    {(props.children ?? []).map(child => {
      const id = typeof child === 'string' ? child : child.id;
      const basePath = typeof child === 'string' ? undefined : child.basePath;
      return <Fragment key={id}>{buildChild(id, basePath)}</Fragment>;
    })}
  </Box>
));

const Text = createComponentImplementation(TextApi, ({ props }) => (
  <Typography variant="body2" component="span">
    {String(props.text ?? '')}
  </Typography>
));

const AgentButton = createComponentImplementation(
  ButtonApi,
  ({ props, buildChild }) => {
    const disabled = useContext(AgentUiDisabled);
    return (
      <Button
        size="small"
        color="primary"
        variant={props.variant === 'primary' ? 'contained' : 'outlined'}
        disabled={disabled}
        onClick={() => props.action?.()}
      >
        {buildChild(props.child)}
      </Button>
    );
  },
);

export const agentUiCatalog: Catalog<ReactComponentImplementation> =
  new Catalog(AGENT_UI_CATALOG_ID, '1.0', [Row, Text, AgentButton]);
