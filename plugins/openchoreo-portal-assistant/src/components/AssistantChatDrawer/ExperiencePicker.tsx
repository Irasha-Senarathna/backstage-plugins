import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import type { Experience } from '../../api/PortalAssistantApi';
import { SomethingElseButton } from '../AgentUi/AskCard';
import { OptionRow } from '../AgentUi/OptionRow';

/**
 * The levels a check authoring user picks from, in the order shown. A pick
 * sends exactly what the option says (its label and description) as the
 * chat's first message; the agent answers it with the welcome for that
 * level.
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
    description: 'Walk me through it, with examples',
    message: "I'm new to checks. Walk me through it, with examples.",
  },
  {
    value: 'experienced',
    label: "I'm familiar with checks",
    description: 'Show me the available facts',
    message: "I'm familiar with checks. Show me the available facts.",
  },
];

/** The opening's words, the same every time. */
const OPENING =
  "Checks help every team follow your security standards. Tell me what you'd like to make sure of, and I'll write the check and test it with you. How would you like to start?";

const useStyles = makeStyles(theme => ({
  text: { margin: 0 },
  rows: {
    display: 'grid',
    gap: theme.spacing(1),
    marginTop: theme.spacing(1.5),
  },
}));

/**
 * The first message of a new check's chat, written by the portal (no model
 * call, so it shows at once): how much the user knows about checks. A pick
 * sends that level's message, and the message stays at the top of the chat
 * with the level ticked. The pick lasts for that chat (Clear asks again),
 * and the assistant suits every reply to it (`scope.experience`).
 */
export const ExperiencePicker = ({
  onPick,
  selected,
  onSomethingElse,
  disabled = false,
}: {
  onPick: (value: Experience) => void;
  /** "Tell me something else": the user types their own request instead. */
  onSomethingElse?: () => void;
  /** The chat moved on without a level: the options are read-only. */
  disabled?: boolean;
  /** The level picked, once it is: the options are then read-only. */
  selected?: Experience;
}) => {
  const classes = useStyles();
  return (
    <Box role="group" aria-label="How would you like to start?">
      <Typography variant="body2" component="p" className={classes.text}>
        {OPENING}
      </Typography>
      <Box className={classes.rows}>
        {EXPERIENCE_LEVELS.map(level => (
          <OptionRow
            key={level.value}
            label={level.label}
            description={level.description}
            selected={selected === level.value}
            disabled={!!selected || disabled}
            onClick={() => onPick(level.value)}
          />
        ))}
        {onSomethingElse && (
          <SomethingElseButton
            disabled={!!selected || disabled}
            onClick={onSomethingElse}
          />
        )}
      </Box>
    </Box>
  );
};
