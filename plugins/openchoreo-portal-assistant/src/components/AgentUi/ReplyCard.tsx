import { useContext, type ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import ChatBubbleOutlineIcon from '@material-ui/icons/ChatBubbleOutline';
import HelpOutlineIcon from '@material-ui/icons/HelpOutline';
import { z } from 'zod';
import { createComponentImplementation } from '@a2ui/react';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { splitQuestion } from './ChangeCard';
import { children, useCardStyles } from './cardStyles';
import { AgentUiComposerContext } from './context';

/**
 * A check authoring reply as the card the model filled: a title, a short
 * summary, sections of label / value lines, answers to click and a text
 * box. The model only fills the card's fields; the agent checks them and
 * builds these components (reply_card_surface in src/agent/a2ui.py).
 * Answers are PickRows and the text box an AskField, so a click or a typed
 * answer is sent as the user's next message.
 *
 * With the drawer's message box (a check authoring chat), the answers are
 * suggestions to pick, one at a time, sent with the box's one Send.
 */

export const ReplyCardApi = {
  name: 'ReplyCard',
  schema: z.object({
    title: CommonSchemas.DynamicString,
    subtitle: CommonSchemas.DynamicString.optional(),
    summary: CommonSchemas.DynamicString,
    sections: CommonSchemas.ChildList,
    // Above the choices; "Pick one" when not set.
    choicesLabel: CommonSchemas.DynamicString.optional(),
    choices: CommonSchemas.ChildList,
    answer: CommonSchemas.ChildList,
  }),
};

export const ReplySectionApi = {
  name: 'ReplySection',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    lines: CommonSchemas.ChildList,
  }),
};

export const ReplyLineApi = {
  name: 'ReplyLine',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicString,
  }),
};

// Unlike RuleLine (short values like "3 or more"), the model's values can
// be longer: label and value both wrap, and a value too long to sit beside
// its label moves under it. Nothing is cut off or squeezed to a letter.
const useStyles = makeStyles(theme => ({
  line: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: theme.spacing(1.5),
    rowGap: theme.spacing(0.25),
  },
  label: {
    flex: '1 1 40%',
    minWidth: 'min(10em, 100%)',
    color: theme.palette.text.secondary,
    overflowWrap: 'anywhere',
  },
  value: {
    flex: '0 1 auto',
    maxWidth: '100%',
    fontWeight: 600,
    color: theme.palette.text.primary,
    overflowWrap: 'anywhere',
  },
}));

export const ReplyCard = createComponentImplementation(
  ReplyCardApi,
  ({ props, buildChild }) => {
    const cardClasses = useCardStyles();
    const [statement, question] = splitQuestion(String(props.summary ?? ''));
    const hasChoices = (props.choices?.length ?? 0) > 0;
    const asks = hasChoices || (props.answer?.length ?? 0) > 0;
    const composer = useContext(AgentUiComposerContext);
    const choices = children(props.choices, buildChild);
    return (
      <Box
        className={cardClasses.card}
        role="group"
        aria-label={String(props.title ?? '')}
      >
        <Box className={cardClasses.head}>
          <span className={cardClasses.icon} aria-hidden="true">
            {asks ? <HelpOutlineIcon /> : <ChatBubbleOutlineIcon />}
          </span>
          <Typography variant="body2" className={cardClasses.title}>
            {props.title}
          </Typography>
          {props.subtitle && (
            <Typography variant="caption" className={cardClasses.subtitle}>
              {props.subtitle}
            </Typography>
          )}
        </Box>
        <Typography variant="body1" className={cardClasses.summary}>
          {statement}
          {question && (
            <>
              {' '}
              <span className={cardClasses.question}>{question}</span>
            </>
          )}
        </Typography>
        {children(props.sections, buildChild)}
        {hasChoices && (
          <Box
            className={`${cardClasses.section} ${cardClasses.changeSection}`}
          >
            <span className={cardClasses.sectionLabel}>
              {composer
                ? 'Choose one, then Send'
                : props.choicesLabel ?? 'Pick one'}
            </span>
            {choices}
          </Box>
        )}
        {children(props.answer, buildChild)}
      </Box>
    );
  },
);

export const ReplySection = createComponentImplementation(
  ReplySectionApi,
  ({ props, buildChild }) => {
    const cardClasses = useCardStyles();
    return (
      <Box className={cardClasses.section}>
        <span className={cardClasses.sectionLabel}>{props.label}</span>
        {children(props.lines, buildChild)}
      </Box>
    );
  },
);

/** A ReplyLine outside A2UI, e.g. in the live progress card. */
export const LineView = ({
  label,
  value,
}: {
  label: ReactNode;
  value: ReactNode;
}) => {
  const classes = useStyles();
  return (
    <Box className={classes.line}>
      <Typography variant="body2" className={classes.label}>
        {label}
      </Typography>
      <Typography variant="body2" className={classes.value}>
        {value}
      </Typography>
    </Box>
  );
};

export const ReplyLine = createComponentImplementation(
  ReplyLineApi,
  ({ props }) => <LineView label={props.label} value={props.value} />,
);
