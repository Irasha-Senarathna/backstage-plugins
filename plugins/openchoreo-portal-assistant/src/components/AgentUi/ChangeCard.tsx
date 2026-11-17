import { useContext, type ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import ButtonBase from '@material-ui/core/ButtonBase';
import Typography from '@material-ui/core/Typography';
import EditOutlinedIcon from '@material-ui/icons/EditOutlined';
import { z } from 'zod';
import { createComponentImplementation } from '@a2ui/react';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { children, useCardStyles, type ChildRef } from './cardStyles';
import { AgentUiDisabled } from './context';

/**
 * The card a check edit question is shown as: the agent's sentence, the
 * rule as it is now, and only the conditions that change, in plain words,
 * with the answer buttons. The agent builds it from the exact rules
 * (src/agent/rule_view.py); a click only sends "yes", a choice number or
 * "no" as the next message. Numbered choices also get a box to type your
 * own answer (an AskField) under them; Yes / No doesn't.
 */

export const ChangeCardApi = {
  name: 'ChangeCard',
  schema: z.object({
    title: CommonSchemas.DynamicString,
    subtitle: CommonSchemas.DynamicString.optional(),
    summary: CommonSchemas.DynamicString.optional(),
    current: CommonSchemas.ChildList,
    changes: CommonSchemas.ChildList,
    footer: CommonSchemas.ChildList,
    answer: CommonSchemas.ChildList.optional(),
  }),
};

export const RuleLineApi = {
  name: 'RuleLine',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicString,
  }),
};

export const ChangeRowApi = {
  name: 'ChangeRow',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    state: z.enum(['changed', 'added', 'removed', 'pick']),
    before: CommonSchemas.DynamicString.optional(),
    after: CommonSchemas.DynamicString.optional(),
  }),
};

export const OptionTileApi = {
  name: 'OptionTile',
  schema: z.object({
    badge: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicString,
    action: CommonSchemas.Action,
  }),
};

/** The summary with its closing question, if any, set apart. */
export const splitQuestion = (summary: string): [string, string] => {
  const match = summary.match(/^(.*[.!])\s+([^.!?]+\?)$/s);
  return match ? [match[1], match[2]] : [summary, ''];
};

export const ChangeCard = createComponentImplementation(
  ChangeCardApi,
  ({ props, buildChild }) => {
    const classes = useCardStyles();
    const [statement, question] = splitQuestion(String(props.summary ?? ''));
    const section = (label: string, refs: ChildRef[] | undefined, extra = '') =>
      refs && refs.length > 0 ? (
        <Box className={`${classes.section} ${extra}`}>
          <span className={classes.sectionLabel}>{label}</span>
          {children(refs, buildChild)}
        </Box>
      ) : null;
    return (
      <Box
        className={classes.card}
        role="group"
        aria-label={String(props.title ?? '')}
      >
        <Box className={classes.head}>
          <span className={classes.icon} aria-hidden="true">
            <EditOutlinedIcon />
          </span>
          <Typography variant="body2" className={classes.title}>
            {props.title}
          </Typography>
          {props.subtitle && (
            <Typography variant="caption" className={classes.subtitle}>
              {props.subtitle}
            </Typography>
          )}
        </Box>
        {statement && (
          <Typography variant="body1" className={classes.summary}>
            {statement}
            {question && (
              <>
                {' '}
                <span className={classes.question}>{question}</span>
              </>
            )}
          </Typography>
        )}
        {section('Current rule', props.current)}
        {section('Change', props.changes, classes.changeSection)}
        <Box className={classes.footer}>
          {children(props.footer, buildChild)}
        </Box>
        {/* Under the choices (the footer), not above them as in AskCard. */}
        {children(props.answer, buildChild)}
      </Box>
    );
  },
);

export const RuleLine = createComponentImplementation(
  RuleLineApi,
  ({ props }) => {
    const classes = useCardStyles();
    return (
      <Box className={classes.line}>
        <Typography variant="body2" className={classes.lineLabel}>
          {props.label}
        </Typography>
        <Typography variant="body2" className={classes.lineValue}>
          {props.value}
        </Typography>
      </Box>
    );
  },
);

export const ChangeRow = createComponentImplementation(
  ChangeRowApi,
  ({ props }) => {
    const classes = useCardStyles();
    const chip = (text: string | undefined, extra: string) => (
      <span className={`${classes.chip} ${extra}`}>{text}</span>
    );
    const arrow = <span aria-hidden="true">→</span>;
    let values: ReactNode;
    switch (props.state) {
      case 'added':
        values = (
          <>
            <span className={classes.tag}>new</span>
            {chip(props.after, classes.after)}
          </>
        );
        break;
      case 'removed':
        values = (
          <>
            {chip(props.before, classes.before)}
            <span className={classes.tag}>removed</span>
          </>
        );
        break;
      case 'pick':
        values = (
          <>
            {chip(props.before, classes.before)}
            {arrow}
            {chip('choose below', classes.pick)}
          </>
        );
        break;
      default:
        values = (
          <>
            {chip(props.before, classes.before)}
            {arrow}
            {chip(props.after, classes.after)}
          </>
        );
    }
    return (
      <Box className={classes.change}>
        <Typography variant="body2" className={classes.changeLabel}>
          {props.label}
        </Typography>
        <span className={classes.values}>{values}</span>
      </Box>
    );
  },
);

export const OptionTile = createComponentImplementation(
  OptionTileApi,
  ({ props }) => {
    const classes = useCardStyles();
    const disabled = useContext(AgentUiDisabled);
    return (
      <ButtonBase
        className={classes.option}
        aria-label={`Option ${props.badge}: ${props.value}`}
        disabled={disabled}
        onClick={() => props.action?.()}
      >
        <span className={classes.badge} aria-hidden="true">
          {props.badge}
        </span>
        <Typography variant="body2" component="span">
          {props.value}
        </Typography>
      </ButtonBase>
    );
  },
);
