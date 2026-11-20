import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import EmojiObjectsOutlinedIcon from '@material-ui/icons/EmojiObjectsOutlined';
import type { Experience } from '../../api/PortalAssistantApi';
import { SomethingElseButton } from '../AgentUi/AskCard';
import { OptionRow } from '../AgentUi/OptionRow';
import { useCardStyles } from '../AgentUi/cardStyles';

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

/** The picker's words as the assistant wrote them (all optional). */
export type LevelWords = { title?: string; summary?: string };

type Component = { component?: string; title?: unknown; summary?: unknown };

/**
 * The words of the assistant's opening that asks how the user wants to work
 * (the agent's level_card_surface): its title and summary. The options keep
 * their own words, so each sends exactly what it says. Undefined when the
 * messages carry no such card.
 */
export function levelWordsFrom(messages: unknown[]): LevelWords | undefined {
  const components = (
    messages[0] as { createSurface?: { components?: Component[] } } | undefined
  )?.createSurface?.components;
  const root = components?.find(c => c.component === 'ReplyCard');
  if (!root) return undefined;
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined;
  return { title: text(root.title), summary: text(root.summary) };
}

const useStyles = makeStyles(theme => ({
  rows: { display: 'grid', gap: theme.spacing(1) },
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
  onSomethingElse,
  disabled = false,
}: {
  onPick: (value: Experience) => void;
  /** "Tell me something else": the user types their own request instead. */
  onSomethingElse?: () => void;
  /** The chat moved on without a level: the card is read-only. */
  disabled?: boolean;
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
          "Checks help every team follow your security standards. Tell me what you'd like to make sure of, and I'll write the check and test it with you. How would you like to start?"}
      </Typography>
      <Box className={`${cardClasses.section} ${classes.rows}`}>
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
