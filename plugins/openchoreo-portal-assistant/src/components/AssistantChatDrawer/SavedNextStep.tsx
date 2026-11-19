import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import CheckCircleOutlineIcon from '@material-ui/icons/CheckCircleOutline';
import type { SavedCheck } from '../ConfirmCard/ConfirmCard';
import { SomethingElseButton } from '../AgentUi/AskCard';
import { OptionRow } from '../AgentUi/OptionRow';
import { useCardStyles } from '../AgentUi/cardStyles';

const useStyles = makeStyles(theme => ({
  // The text is the card's last part: no line under it.
  last: { borderBottom: 'none' },
  rows: { display: 'grid', gap: theme.spacing(1) },
}));

/** The option that opens the facts list, and the words it sends. */
export const SHOW_FACTS = {
  label: 'Show me the available facts',
  description: 'See what else you can check, with examples',
};

/**
 * What comes after a beginner saved their check: the facts list, as a user
 * familiar with checks sees it, or their own request.
 */
export type NextStepOptions = {
  onShowFacts: () => void;
  onSomethingElse: () => void;
  /** The facts list was asked for: its option stays ticked. */
  picked?: boolean;
  /** The chat moved on: the options are read-only. */
  disabled?: boolean;
};

/** What the follow-up says, by how the check was saved. */
export function nextStepWords(saved: SavedCheck): {
  title: string;
  text: string;
} {
  if (saved.status === 'draft') {
    return {
      title: 'Saved as a draft',
      text: "It doesn't change any scores until you publish it.",
    };
  }
  if (saved.wasPublished) {
    return {
      title: 'Saved, still published',
      text: "Every entity's score now uses the new rule.",
    };
  }
  return {
    title: 'Published',
    text: "Every entity's score now includes this check.",
  };
}

/**
 * The assistant's next step after a save card saved a check: what the save
 * did — a test is offered only before saving — and, with `next`, what to do
 * now. The drawer adds it to the chat; it is never sent to the agent.
 */
export const SavedNextStep = ({
  saved,
  next,
}: {
  saved: SavedCheck;
  next?: NextStepOptions;
}) => {
  const cardClasses = useCardStyles();
  const classes = useStyles();
  const { title, text } = nextStepWords(saved);
  return (
    <Box className={cardClasses.card} role="group" aria-label={title}>
      <Box className={cardClasses.head}>
        <span className={cardClasses.icon} aria-hidden="true">
          <CheckCircleOutlineIcon />
        </span>
        <Typography variant="body2" className={cardClasses.title}>
          {title}
        </Typography>
        <Typography variant="caption" className={cardClasses.subtitle}>
          {saved.name}
        </Typography>
      </Box>
      <Typography
        variant="body1"
        className={`${cardClasses.summary} ${next ? '' : classes.last}`}
      >
        {next
          ? `${text} Would you like to see what else you can check, or do you have your own rule in mind?`
          : text}
      </Typography>
      {next && (
        <>
          <Box className={`${cardClasses.section} ${classes.rows}`}>
            <OptionRow
              label={SHOW_FACTS.label}
              description={SHOW_FACTS.description}
              selected={next.picked}
              disabled={next.picked || next.disabled}
              onClick={next.onShowFacts}
            />
          </Box>
          <SomethingElseButton
            disabled={next.picked || next.disabled}
            onClick={next.onSomethingElse}
          />
        </>
      )}
    </Box>
  );
};
