import { createContext, useContext } from 'react';
import Box from '@material-ui/core/Box';
import ButtonBase from '@material-ui/core/ButtonBase';
import IconButton from '@material-ui/core/IconButton';
import Typography from '@material-ui/core/Typography';
import { alpha, makeStyles } from '@material-ui/core/styles';
import ArrowForwardIcon from '@material-ui/icons/ArrowForward';
import CheckBoxIcon from '@material-ui/icons/CheckBox';
import CheckBoxOutlineBlankIcon from '@material-ui/icons/CheckBoxOutlineBlank';
import EditOutlinedIcon from '@material-ui/icons/EditOutlined';
import HelpOutlineIcon from '@material-ui/icons/HelpOutline';
import ReportProblemOutlinedIcon from '@material-ui/icons/ReportProblemOutlined';
import { z } from 'zod';
import { createComponentImplementation } from '@a2ui/react';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { children, useCardStyles, type ChildRef } from './cardStyles';
import { AgentUiComposerContext, AgentUiDisabled } from './context';

/**
 * A check authoring reply that drafts no rule — no fact measures what was
 * asked, the entity kind isn't covered, or a value is needed first — as a
 * card: what's wrong in one sentence and clear answers to click, with a box
 * to type your own (an AskField). The agent builds it from the reply
 * (src/agent/reply_view.py); a click or a typed answer is sent as the
 * user's next message.
 */

export const NoticeCardApi = {
  name: 'NoticeCard',
  schema: z.object({
    tone: z.enum(['warn', 'ask']),
    title: CommonSchemas.DynamicString,
    subtitle: CommonSchemas.DynamicString.optional(),
    summary: CommonSchemas.DynamicString,
    picksLabel: CommonSchemas.DynamicString.optional(),
    picks: CommonSchemas.ChildList,
    chipsLabel: CommonSchemas.DynamicString.optional(),
    chips: CommonSchemas.ChildList,
    answer: CommonSchemas.ChildList.optional(),
    footer: CommonSchemas.ChildList,
    note: CommonSchemas.DynamicString.optional(),
  }),
};

export const PickRowApi = {
  name: 'PickRow',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    // What a click sends, for ✎ to put in the message box first.
    text: z.string().optional(),
    action: CommonSchemas.Action,
  }),
};

/**
 * A card whose answers may be picked together ("pick any"): its PickRows
 * select instead of sending, and the card writes the picks to the message
 * box, sent with its Send.
 */
export const PickAny = createContext<
  { picked: string[]; toggle: (text: string) => void } | undefined
>(undefined);

export const PickChipApi = {
  name: 'PickChip',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    action: CommonSchemas.Action,
  }),
};

const useStyles = makeStyles(theme => ({
  warn: {
    color: theme.palette.warning.main,
    backgroundColor: alpha(theme.palette.warning.main, 0.14),
  },
  ask: {},
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(1.25),
    width: '100%',
    textAlign: 'left',
    padding: theme.spacing(0.875, 1.25),
    border: `1px solid ${alpha(theme.palette.primary.main, 0.55)}`,
    borderRadius: theme.shape.borderRadius,
    color: theme.palette.text.primary,
    '& svg': { fontSize: 16, color: theme.palette.primary.main },
    '&:hover': { backgroundColor: alpha(theme.palette.primary.main, 0.12) },
    '&.Mui-focusVisible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
    '&.Mui-disabled': { opacity: 0.5 },
  },
  rowLabel: { fontWeight: 500 },
  // A picked answer of a "pick any" card.
  rowOn: { backgroundColor: alpha(theme.palette.primary.main, 0.16) },
  withEdit: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(0.5),
    '& > :first-child': { flex: 1, minWidth: 0 },
  },
  chips: { display: 'flex', flexWrap: 'wrap', gap: theme.spacing(1) },
  chip: {
    padding: theme.spacing(0.5, 1.5),
    border: `1px solid ${alpha(theme.palette.primary.main, 0.55)}`,
    borderRadius: 999,
    color: theme.palette.text.primary,
    fontWeight: 500,
    '&:hover': { backgroundColor: alpha(theme.palette.primary.main, 0.12) },
    '&.Mui-focusVisible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
    '&.Mui-disabled': { opacity: 0.5 },
  },
  note: { color: theme.palette.text.secondary },
}));

const Section = ({
  label,
  refs,
  buildChild,
  className,
  tinted,
}: {
  label?: string;
  refs?: ChildRef[];
  buildChild: (id: string, basePath?: string) => React.ReactNode;
  className?: string;
  tinted?: boolean;
}) => {
  const cardClasses = useCardStyles();
  if (!refs || refs.length === 0) return null;
  return (
    <Box
      className={`${cardClasses.section} ${
        tinted ? cardClasses.changeSection : ''
      }`}
    >
      {label && <span className={cardClasses.sectionLabel}>{label}</span>}
      <Box className={className}>{children(refs, buildChild)}</Box>
    </Box>
  );
};

export const NoticeCard = createComponentImplementation(
  NoticeCardApi,
  ({ props, buildChild }) => {
    const cardClasses = useCardStyles();
    const classes = useStyles();
    const hasFooter = (props.footer?.length ?? 0) > 0 || !!props.note;
    return (
      <Box
        className={cardClasses.card}
        role="group"
        aria-label={String(props.title ?? '')}
      >
        <Box className={cardClasses.head}>
          <span
            className={`${cardClasses.icon} ${classes[props.tone]}`}
            aria-hidden="true"
          >
            {props.tone === 'warn' ? (
              <ReportProblemOutlinedIcon />
            ) : (
              <HelpOutlineIcon />
            )}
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
          {props.summary}
        </Typography>
        <Section
          label={props.picksLabel}
          refs={props.picks}
          buildChild={buildChild}
          tinted
        />
        <Section
          label={props.chipsLabel}
          refs={props.chips}
          buildChild={buildChild}
          className={classes.chips}
        />
        {children(props.answer, buildChild)}
        {hasFooter && (
          <Box className={cardClasses.footer}>
            {children(props.footer, buildChild)}
            {props.note && (
              <Typography variant="body2" className={classes.note}>
                {props.note}
              </Typography>
            )}
          </Box>
        )}
      </Box>
    );
  },
);

export const PickRow = createComponentImplementation(
  PickRowApi,
  ({ props }) => {
    const classes = useStyles();
    const disabled = useContext(AgentUiDisabled);
    const composer = useContext(AgentUiComposerContext);
    const pickAny = useContext(PickAny);
    const text = props.text ?? '';
    const label = (
      <Typography variant="body2" component="span" className={classes.rowLabel}>
        {props.label}
      </Typography>
    );
    if (pickAny && text) {
      const on = pickAny.picked.includes(text);
      return (
        <ButtonBase
          className={`${classes.row} ${on ? classes.rowOn : ''}`}
          aria-pressed={on}
          disabled={disabled}
          onClick={() => pickAny.toggle(text)}
        >
          {label}
          {on ? (
            <CheckBoxIcon aria-hidden="true" />
          ) : (
            <CheckBoxOutlineBlankIcon aria-hidden="true" />
          )}
        </ButtonBase>
      );
    }
    const row = (
      <ButtonBase
        className={classes.row}
        disabled={disabled}
        onClick={() => props.action?.()}
      >
        {label}
        <ArrowForwardIcon aria-hidden="true" />
      </ButtonBase>
    );
    // With the drawer's message box: ✎ puts the answer there to change it
    // before sending; a click on the answer still sends it at once.
    if (!composer || !text) return row;
    return (
      <Box className={classes.withEdit}>
        {row}
        <IconButton
          size="small"
          aria-label={`Change "${props.label}" before sending`}
          disabled={disabled}
          onClick={() => composer.write(text)}
        >
          <EditOutlinedIcon fontSize="small" />
        </IconButton>
      </Box>
    );
  },
);

export const PickChip = createComponentImplementation(
  PickChipApi,
  ({ props }) => {
    const classes = useStyles();
    const disabled = useContext(AgentUiDisabled);
    return (
      <ButtonBase
        className={classes.chip}
        disabled={disabled}
        onClick={() => props.action?.()}
      >
        <Typography variant="body2" component="span">
          {props.label}
        </Typography>
      </ButtonBase>
    );
  },
);
