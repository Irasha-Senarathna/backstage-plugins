import type { ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import CheckCircleOutlineIcon from '@material-ui/icons/CheckCircleOutline';
import type { SavedCheck } from '../ConfirmCard/ConfirmCard';
import { useCardStyles } from '../AgentUi/cardStyles';

/** What the follow-up says, by how the check was saved. */
export function nextStepWords(saved: SavedCheck): {
  title: string;
  text: string;
} {
  if (saved.status === 'draft') {
    return {
      title: 'Saved as a draft',
      text: "It doesn't change any scores until you publish it. Try it on a component to see whether it passes. A test saves nothing.",
    };
  }
  if (saved.wasPublished) {
    return {
      title: 'Saved, still published',
      text: 'Try the new rule on a component to see how it scores now.',
    };
  }
  return {
    title: 'Published',
    text: 'Try it on a component to see how that component scores.',
  };
}

/**
 * The assistant's next step after a save card saved a check: what the save
 * did and an offer to try the check on a component (`children`, the
 * picker). The drawer adds it to the chat; it is never sent to the agent.
 */
export const SavedNextStep = ({
  saved,
  children,
}: {
  saved: SavedCheck;
  children: ReactNode;
}) => {
  const cardClasses = useCardStyles();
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
      <Typography variant="body1" className={cardClasses.summary}>
        {text}
      </Typography>
      <Box className={cardClasses.section}>{children}</Box>
    </Box>
  );
};
