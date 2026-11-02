import { useState } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Checkbox from '@material-ui/core/Checkbox';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import CheckCircleOutlineIcon from '@material-ui/icons/CheckCircleOutline';
import ErrorOutlineIcon from '@material-ui/icons/ErrorOutline';
import ReportProblemOutlinedIcon from '@material-ui/icons/ReportProblemOutlined';
import { useApi } from '@backstage/core-plugin-api';
import {
  portalAssistantApiRef,
  type CheckStatus,
  type ConfirmationRequired,
  type ConfirmResult,
} from '../../api/PortalAssistantApi';

const useStyles = makeStyles(theme => ({
  card: {
    marginTop: theme.spacing(1),
    padding: theme.spacing(1.5),
    border: `1px solid ${theme.palette.divider}`,
    borderRadius: theme.shape.borderRadius,
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1),
  },
  rule: {
    fontFamily: 'monospace',
    fontSize: 12,
    overflowX: 'auto',
    margin: 0,
  },
  line: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: theme.spacing(0.5),
  },
  buttons: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
  },
  ok: { color: theme.palette.success.main },
  warn: { color: theme.palette.warning.main },
  bad: { color: theme.palette.error.main },
}));

type Choice = { status: CheckStatus; label: string; primary?: boolean };

/** The buttons the card offers, by kind and the check's current status. */
function choicesFor(card: ConfirmationRequired): Choice[] {
  if (card.kind === 'update' && card.status === 'published') {
    return [
      { status: 'published', label: 'Save and keep published', primary: true },
      { status: 'draft', label: 'Save as draft (unpublish)' },
    ];
  }
  return [
    { status: 'draft', label: 'Save as draft', primary: true },
    { status: 'published', label: 'Save and publish' },
  ];
}

type Phase =
  | { name: 'open' }
  | { name: 'saving' }
  | { name: 'saved'; result: ConfirmResult; asked: CheckStatus }
  | { name: 'failed'; message: string }
  | { name: 'cancelled' };

/**
 * The confirm card for a check change the assistant drafted. Nothing is
 * saved until the user picks a button; the change itself is fixed by the
 * card's signed token, the click only picks the status to end in and
 * whether the suggested texts are applied. One save per card.
 */
export const ConfirmCard = ({
  card,
  onSaved,
}: {
  card: ConfirmationRequired;
  /** Called after a save, e.g. to refresh a check list. */
  onSaved?: (result: ConfirmResult) => void;
}) => {
  const classes = useStyles();
  const api = useApi(portalAssistantApiRef);
  const [phase, setPhase] = useState<Phase>({ name: 'open' });
  const [applyTexts, setApplyTexts] = useState(true);
  const textChanges = card.text_changes ?? [];
  const problems = card.problems ?? [];

  const save = async (status: CheckStatus) => {
    setPhase({ name: 'saving' });
    try {
      const result = await api.confirmChange(card.token, status, applyTexts);
      setPhase({ name: 'saved', result, asked: status });
      onSaved?.(result);
    } catch (e) {
      setPhase({
        name: 'failed',
        message:
          e instanceof Error ? e.message : 'The change could not be saved.',
      });
    }
  };

  const title =
    card.kind === 'create'
      ? `Create check "${card.check_name}"`
      : `Save changes to "${card.check_name}"`;
  const publishes = (status: CheckStatus) =>
    status === 'published' && card.status !== 'published';

  return (
    <Box className={classes.card} role="group" aria-label={title}>
      <Typography variant="subtitle2">{title}</Typography>

      {card.kind === 'update' && card.status && (
        <Typography variant="caption" color="textSecondary">
          Now: {card.status === 'published' ? 'Published' : 'Draft'}
        </Typography>
      )}
      {card.kind === 'create' && (
        <Box>
          {card.description && (
            <Typography variant="body2">
              <strong>Description:</strong> {card.description}
            </Typography>
          )}
          {card.fact_ids && card.fact_ids.length > 0 && (
            <Typography variant="body2">
              <strong>Fact retriever:</strong> {card.fact_ids.join(', ')}
            </Typography>
          )}
          {card.category && (
            <Typography variant="body2">
              <strong>Category:</strong> {card.category}
            </Typography>
          )}
          {card.tier && (
            <Typography variant="body2">
              <strong>Maturity tier:</strong> {card.tier}
            </Typography>
          )}
        </Box>
      )}

      <Box>
        <Typography variant="body2">
          <strong>{card.kind === 'create' ? 'Rule' : 'New rule'}</strong>
        </Typography>
        <pre className={classes.rule}>{card.new_rule}</pre>
        {card.current_rule && (
          <details>
            <summary>
              <Typography variant="caption">Current rule</Typography>
            </summary>
            <pre className={classes.rule}>{card.current_rule}</pre>
          </details>
        )}
      </Box>

      {textChanges.length > 0 && (
        <Box>
          {textChanges.map(change => (
            <Typography key={change.field} variant="body2">
              <strong>{change.label}:</strong>{' '}
              {change.old && (
                <>
                  <s>{change.old}</s> →{' '}
                </>
              )}
              {change.new}
            </Typography>
          ))}
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={applyTexts}
                disabled={phase.name !== 'open'}
                onChange={e => setApplyTexts(e.target.checked)}
              />
            }
            label={
              <Typography variant="body2">
                Also apply the suggested text
              </Typography>
            }
          />
        </Box>
      )}

      {card.valid ? (
        <Box className={classes.line}>
          <CheckCircleOutlineIcon fontSize="small" className={classes.ok} />
          <Typography variant="body2">Rule is valid</Typography>
        </Box>
      ) : (
        <Box>
          <Box className={classes.line}>
            <ErrorOutlineIcon fontSize="small" className={classes.bad} />
            <Typography variant="body2">
              This rule can't be saved yet:
            </Typography>
          </Box>
          {problems.map(problem => (
            <Typography key={problem} variant="body2">
              • {problem}
            </Typography>
          ))}
        </Box>
      )}

      {(phase.name === 'open' || phase.name === 'saving') && (
        <>
          <Box className={classes.buttons}>
            {card.valid &&
              choicesFor(card).map(choice => (
                <Button
                  key={choice.status}
                  size="small"
                  variant={choice.primary ? 'contained' : 'outlined'}
                  color="primary"
                  disabled={phase.name === 'saving'}
                  onClick={() => save(choice.status)}
                >
                  {choice.label}
                </Button>
              ))}
            <Button
              size="small"
              disabled={phase.name === 'saving'}
              onClick={() => setPhase({ name: 'cancelled' })}
            >
              {card.valid ? 'Cancel' : 'Dismiss'}
            </Button>
          </Box>
          {card.valid &&
            (card.status === 'published' ||
              choicesFor(card).some(c => publishes(c.status))) && (
              <Typography variant="caption" color="textSecondary">
                {card.status === 'published'
                  ? "Saving changes this published check for every entity's score at once."
                  : "Publishing changes every entity's score at once."}
              </Typography>
            )}
          {phase.name === 'saving' && (
            <Typography variant="body2">Saving…</Typography>
          )}
        </>
      )}

      {phase.name === 'saved' && (
        <Box className={classes.line} role="status">
          {phase.result.status === phase.asked ? (
            <CheckCircleOutlineIcon fontSize="small" className={classes.ok} />
          ) : (
            <ReportProblemOutlinedIcon
              fontSize="small"
              className={classes.warn}
            />
          )}
          <Typography variant="body2">{phase.result.message}</Typography>
        </Box>
      )}
      {phase.name === 'failed' && (
        <Box className={classes.line} role="alert">
          <ErrorOutlineIcon fontSize="small" className={classes.bad} />
          <Typography variant="body2">{phase.message}</Typography>
        </Box>
      )}
      {phase.name === 'cancelled' && (
        <Typography variant="body2" color="textSecondary">
          Not saved. You can still copy the rule above into the form.
        </Typography>
      )}
    </Box>
  );
};
