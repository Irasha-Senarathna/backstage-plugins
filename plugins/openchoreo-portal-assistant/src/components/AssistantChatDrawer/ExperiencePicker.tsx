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

// Kept in the browser, so the next chat starts at the same level.
const STORAGE_KEY = 'openchoreo-portal-assistant.experience';

export function loadExperience(): Experience | undefined {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return EXPERIENCE_LEVELS.find(l => l.value === value)?.value;
  } catch {
    return undefined;
  }
}

export function saveExperience(value: Experience) {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Not kept: the picker shows again next time.
  }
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
  level: { textTransform: 'none', fontWeight: 500 },
}));

/**
 * The first card of a check authoring chat when the user hasn't said how
 * much they know about checks yet. The pick is kept, and the assistant suits
 * its welcome and every reply to it (`scope.experience`).
 */
export const ExperiencePicker = ({
  onPick,
}: {
  onPick: (value: Experience) => void;
}) => {
  const cardClasses = useCardStyles();
  const classes = useStyles();
  return (
    <Box
      className={cardClasses.card}
      role="group"
      aria-label="How would you like to work?"
    >
      <Box className={cardClasses.head}>
        <span className={cardClasses.icon} aria-hidden="true">
          <EmojiObjectsOutlinedIcon />
        </span>
        <Typography variant="body2" className={cardClasses.title}>
          How would you like to work?
        </Typography>
      </Box>
      <Typography variant="body1" className={cardClasses.summary}>
        I help you write security checks, and I'll suit my answers to you. You
        can change this any time at the top of the assistant.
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
                {level.description}
              </Typography>
            </span>
            <ArrowForwardIcon aria-hidden="true" />
          </ButtonBase>
        ))}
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
