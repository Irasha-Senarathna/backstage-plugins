import Box from '@material-ui/core/Box';
import ButtonBase from '@material-ui/core/ButtonBase';
import Typography from '@material-ui/core/Typography';
import { alpha, makeStyles } from '@material-ui/core/styles';
import ArrowForwardIcon from '@material-ui/icons/ArrowForward';
import CheckCircleIcon from '@material-ui/icons/CheckCircle';
import EmojiObjectsOutlinedIcon from '@material-ui/icons/EmojiObjectsOutlined';
import type { Experience } from '../../api/PortalAssistantApi';
import { useCardStyles } from '../AgentUi/cardStyles';

/**
 * The levels a check authoring user picks from, in the order shown, and
 * the message a pick sends as the chat's first: the agent answers it with
 * the welcome for that level.
 */
export const EXPERIENCE_LEVELS: {
  value: Experience;
  label: string;
  description: string;
  message: string;
}[] = [
  {
    value: 'beginner',
    label: 'New to checks',
    description: 'Walk me through it step by step, with examples.',
    message: "I'm new to security checks. Please guide me step by step.",
  },
  {
    value: 'intermediate',
    label: 'I know what I want',
    description: "I'll describe the rule in plain words.",
    message:
      'I know what I want to check. Help me write it from a plain description.',
  },
  {
    value: 'expert',
    label: 'Expert',
    description: "I'll name facts and values; keep it brief.",
    message:
      "I'm experienced with checks. Show me the facts and let me write rules directly.",
  },
];

/** The picker's words as the assistant wrote them (all optional). */
export type LevelWords = {
  title?: string;
  summary?: string;
  descriptions: Partial<Record<Experience, string>>;
};

type Component = {
  component?: string;
  title?: unknown;
  summary?: unknown;
  label?: unknown;
  value?: unknown;
};

/**
 * The words of the assistant's opening that asks how the user wants to work
 * (the agent's level_card_surface): its title and summary, and the line it
 * wrote for each level. Undefined when the messages carry no such card.
 */
export function levelWordsFrom(messages: unknown[]): LevelWords | undefined {
  const components = (
    messages[0] as { createSurface?: { components?: Component[] } } | undefined
  )?.createSurface?.components;
  const root = components?.find(c => c.component === 'ReplyCard');
  if (!components || !root) return undefined;
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined;
  const descriptions: LevelWords['descriptions'] = {};
  for (const line of components) {
    if (line.component !== 'ReplyLine') continue;
    const level = EXPERIENCE_LEVELS.find(l => l.label === line.label);
    const value = text(line.value);
    if (level && value) descriptions[level.value] = value;
  }
  return { title: text(root.title), summary: text(root.summary), descriptions };
}

const useStyles = makeStyles(theme => ({
  rows: { display: 'grid', gap: theme.spacing(1) },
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
  },
  // The level picked: kept in view, ticked; the others step back.
  rowOn: {
    backgroundColor: alpha(theme.palette.primary.main, 0.16),
    '&.Mui-disabled': { color: theme.palette.text.primary },
  },
  rowOff: { '&.Mui-disabled': { opacity: 0.5 } },
  rowText: { display: 'grid', gap: 2 },
  rowLabel: { fontWeight: 500 },
  rowDescription: { color: theme.palette.text.secondary },
}));

/**
 * The first card of a check authoring chat: how much the user knows about
 * checks. A pick sends that level's message, and the card stays at the top
 * of the chat with the level ticked. The pick lasts for that chat (Clear
 * asks again), and the assistant suits every reply to it
 * (`scope.experience`).
 */
export const ExperiencePicker = ({
  onPick,
  words,
  selected,
}: {
  onPick: (value: Experience) => void;
  /** The assistant's own words; the built-in ones until they arrive. */
  words?: LevelWords;
  /** The level picked, once it is: the card is then read-only. */
  selected?: Experience;
}) => {
  const cardClasses = useCardStyles();
  const classes = useStyles();
  const title = words?.title ?? 'How would you like to work?';
  return (
    <Box className={cardClasses.card} role="group" aria-label={title}>
      <Box className={cardClasses.head}>
        <span className={cardClasses.icon} aria-hidden="true">
          <EmojiObjectsOutlinedIcon />
        </span>
        <Typography variant="body2" className={cardClasses.title}>
          {title}
        </Typography>
      </Box>
      <Typography variant="body1" className={cardClasses.summary}>
        {words?.summary ??
          "I help you write security checks, and I'll suit my answers to you."}
      </Typography>
      <Box className={`${cardClasses.section} ${classes.rows}`}>
        {EXPERIENCE_LEVELS.map(level => (
          <ButtonBase
            key={level.value}
            className={`${classes.row} ${
              selected === level.value ? classes.rowOn : classes.rowOff
            }`}
            disabled={!!selected}
            aria-pressed={selected === level.value}
            onClick={() => onPick(level.value)}
          >
            <span className={classes.rowText}>
              <Typography
                variant="body2"
                component="span"
                className={classes.rowLabel}
              >
                {level.label}
              </Typography>
              <Typography
                variant="caption"
                component="span"
                className={classes.rowDescription}
              >
                {words?.descriptions[level.value] ?? level.description}
              </Typography>
            </span>
            {selected === level.value ? (
              <CheckCircleIcon aria-hidden="true" />
            ) : (
              <ArrowForwardIcon aria-hidden="true" />
            )}
          </ButtonBase>
        ))}
      </Box>
    </Box>
  );
};
