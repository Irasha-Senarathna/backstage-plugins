import { useState } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import ButtonBase from '@material-ui/core/ButtonBase';
import Menu from '@material-ui/core/Menu';
import MenuItem from '@material-ui/core/MenuItem';
import Typography from '@material-ui/core/Typography';
import { alpha, makeStyles } from '@material-ui/core/styles';
import ArrowDropDownIcon from '@material-ui/icons/ArrowDropDown';
import ArrowForwardIcon from '@material-ui/icons/ArrowForward';
import EmojiObjectsOutlinedIcon from '@material-ui/icons/EmojiObjectsOutlined';
import type { Experience } from '../../api/PortalAssistantApi';
import { useCardStyles } from '../AgentUi/cardStyles';

/** The levels a check authoring user picks from, in the order shown. */
export const EXPERIENCE_LEVELS: {
  value: Experience;
  label: string;
  short: string;
  description: string;
}[] = [
  {
    value: 'beginner',
    label: 'New to checks',
    short: 'Beginner',
    description: 'Walk me through it step by step, with examples.',
  },
  {
    value: 'intermediate',
    label: 'I know what I want',
    short: 'Intermediate',
    description: "I'll describe the rule in plain words.",
  },
  {
    value: 'expert',
    label: 'Expert',
    short: 'Expert',
    description: "I'll name facts and values; keep it brief.",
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
  rowText: { display: 'grid', gap: 2 },
  rowLabel: { fontWeight: 500 },
  rowDescription: { color: theme.palette.text.secondary },
  hint: { color: theme.palette.text.secondary },
  level: { textTransform: 'none', fontWeight: 500 },
}));

/**
 * The first card of a check authoring chat when the user hasn't said how
 * much they know about checks yet. The pick lasts for that chat, and the
 * assistant suits its welcome and every reply to it (`scope.experience`).
 */
export const ExperiencePicker = ({
  onPick,
  words,
}: {
  onPick: (value: Experience) => void;
  /** The assistant's own words; the built-in ones until they arrive. */
  words?: LevelWords;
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
            className={classes.row}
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
            <ArrowForwardIcon aria-hidden="true" />
          </ButtonBase>
        ))}
        <Typography variant="caption" className={classes.hint}>
          You can change this any time in this chat, at the top of the
          assistant.
        </Typography>
      </Box>
    </Box>
  );
};

/** The drawer header's control to change the level picked. */
export const ExperienceMenu = ({
  value,
  onChange,
}: {
  value: Experience;
  onChange: (value: Experience) => void;
}) => {
  const classes = useStyles();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const current = EXPERIENCE_LEVELS.find(l => l.value === value);
  return (
    <>
      <Button
        size="small"
        className={classes.level}
        aria-label={`Experience: ${current?.short}. Change`}
        aria-haspopup="true"
        endIcon={<ArrowDropDownIcon />}
        onClick={e => setAnchor(e.currentTarget)}
      >
        {current?.short}
      </Button>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        keepMounted={false}
      >
        {EXPERIENCE_LEVELS.map(level => (
          <MenuItem
            key={level.value}
            selected={level.value === value}
            onClick={() => {
              setAnchor(null);
              onChange(level.value);
            }}
          >
            {level.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};
