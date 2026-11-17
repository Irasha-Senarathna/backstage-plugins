import { useState, type ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Checkbox from '@material-ui/core/Checkbox';
import Chip from '@material-ui/core/Chip';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import IconButton from '@material-ui/core/IconButton';
import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import { alpha, makeStyles } from '@material-ui/core/styles';
import AddIcon from '@material-ui/icons/Add';
import CheckCircleOutlineIcon from '@material-ui/icons/CheckCircleOutline';
import ErrorOutlineIcon from '@material-ui/icons/ErrorOutline';
import FileCopyOutlinedIcon from '@material-ui/icons/FileCopyOutlined';
import ReportProblemOutlinedIcon from '@material-ui/icons/ReportProblemOutlined';
import SaveOutlinedIcon from '@material-ui/icons/SaveOutlined';
import { useApi } from '@backstage/core-plugin-api';
import {
  portalAssistantApiRef,
  type CheckStatus,
  type ConfirmationRequired,
  type ConfirmResult,
} from '../../api/PortalAssistantApi';
import { useButtonStyles, useCardStyles } from '../AgentUi/cardStyles';

// The card's frame, sections and buttons come from the shared card styles
// (../AgentUi/cardStyles), so it looks like the edit question's change card.
const useStyles = makeStyles(theme => ({
  head: { gridTemplateColumns: 'auto minmax(0, 1fr) auto' },
  // The reply's own words (e.g. a dry-run summary), as Markdown.
  note: {
    '& > :first-child': { marginTop: 0 },
    '& > :last-child': { marginBottom: 0 },
    '& p, & ul': { margin: theme.spacing(0, 0, 0.75) },
    '& ul': { paddingLeft: theme.spacing(2.5) },
  },
  chip: { gridRow: 'span 2' },
  published: {
    color: theme.palette.success.main,
    borderColor: alpha(theme.palette.success.main, 0.5),
  },
  label: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(0.5),
  },
  condition: {
    fontFamily: 'monospace',
    fontSize: 12,
    overflowWrap: 'anywhere',
  },
  json: {
    fontFamily: 'monospace',
    fontSize: 12,
    margin: 0,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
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
  footer: {
    display: 'grid',
    gap: theme.spacing(1),
    padding: theme.spacing(1.25, 1.75),
    borderTop: `1px solid ${theme.palette.divider}`,
  },
  ok: { color: theme.palette.success.main },
  warn: { color: theme.palette.warning.main },
  bad: { color: theme.palette.error.main },
}));

const OPERATOR_SIGNS: Record<string, string> = {
  equal: '=',
  notEqual: '≠',
  greaterThan: '>',
  greaterThanInclusive: '≥',
  lessThan: '<',
  lessThanInclusive: '≤',
  in: 'in',
  notIn: 'not in',
};

type Leaf = { fact: string; operator: string; value: unknown };

/** A flat all/any rule as one line per condition; null for anything else. */
function conditionLines(
  ruleJson: string,
): { joiner: 'all' | 'any'; leaves: Leaf[] } | null {
  let rule: Record<string, unknown>;
  try {
    rule = JSON.parse(ruleJson);
  } catch {
    return null;
  }
  const joiner = (['all', 'any'] as const).find(key =>
    Array.isArray(rule?.[key]),
  );
  if (!joiner) return null;
  const leaves = rule[joiner] as Leaf[];
  const flat = leaves.every(
    leaf =>
      leaf &&
      typeof leaf.fact === 'string' &&
      typeof leaf.operator === 'string',
  );
  return flat ? { joiner, leaves } : null;
}

/** The rule as readable conditions, or the JSON when it's nested. */
const RuleView = ({ ruleJson }: { ruleJson: string }) => {
  const classes = useStyles();
  const lines = conditionLines(ruleJson);
  if (!lines) return <pre className={classes.json}>{ruleJson}</pre>;
  return (
    <Box>
      {lines.leaves.length > 1 && (
        <Typography variant="caption" color="textSecondary">
          {lines.joiner === 'all' ? 'All of:' : 'Any of:'}
        </Typography>
      )}
      {lines.leaves.map((leaf, i) => (
        <Typography key={i} className={classes.condition}>
          {leaf.fact} {OPERATOR_SIGNS[leaf.operator] ?? leaf.operator}{' '}
          {JSON.stringify(leaf.value)}
        </Typography>
      ))}
    </Box>
  );
};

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
 * The confirm card for a check change the assistant drafted — the one place
 * the change is shown. Nothing is saved until the user picks a button; the
 * change itself is fixed by the card's signed token, the click only picks
 * the status to end in and whether the suggested texts are applied. One
 * save per card.
 */
export const ConfirmCard = ({
  card,
  onSaved,
  plain,
  note,
}: {
  card: ConfirmationRequired;
  /** Called after a save, e.g. to refresh a check list. */
  onSaved?: (result: ConfirmResult) => void;
  /**
   * The rule in plain words, when the agent sent the card as an A2UI save
   * card: what changes for an edit, the conditions for a new check.
   */
  plain?: ReactNode;
  /**
   * The reply's own words, shown at the top when the agent sent the card as
   * an A2UI save card (the drawer then shows the card instead of the text).
   */
  note?: ReactNode;
}) => {
  const classes = useStyles();
  const cardClasses = useCardStyles();
  const buttonClasses = useButtonStyles();
  const api = useApi(portalAssistantApiRef);
  const [phase, setPhase] = useState<Phase>({ name: 'open' });
  const [applyTexts, setApplyTexts] = useState(true);
  const [copied, setCopied] = useState(false);
  const textChanges = card.text_changes ?? [];
  const problems = card.problems ?? [];
  const warnings = card.warnings ?? [];
  const isNew = card.kind === 'create';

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

  // The rule in the form the check editor's Rule field takes.
  const copyRule = async () => {
    try {
      const conditions = JSON.parse(card.new_rule);
      await navigator.clipboard.writeText(
        JSON.stringify({ conditions }, null, 2),
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  let statusLabel = 'Draft';
  if (isNew) statusLabel = 'New check';
  else if (card.status === 'published') statusLabel = 'Published';

  return (
    <Box
      className={cardClasses.card}
      role="group"
      aria-label={`${isNew ? 'Create' : 'Save'} check ${card.check_name}`}
    >
      <Box className={`${cardClasses.head} ${classes.head}`}>
        <span className={cardClasses.icon} aria-hidden="true">
          {isNew ? <AddIcon /> : <SaveOutlinedIcon />}
        </span>
        <Typography variant="body2" className={cardClasses.title}>
          {card.check_name}
        </Typography>
        <Chip
          size="small"
          variant="outlined"
          label={statusLabel}
          className={`${classes.chip} ${
            card.status === 'published' ? classes.published : ''
          }`}
        />
        {isNew && (
          <Typography variant="caption" className={cardClasses.subtitle}>
            {[
              card.fact_ids?.join(', '),
              card.category,
              card.tier && `${card.tier} tier`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        )}
      </Box>

      {note && (
        <Box className={`${cardClasses.summary} ${classes.note}`}>{note}</Box>
      )}

      {isNew && card.description && (
        <Typography variant="body1" className={cardClasses.summary}>
          {card.description}
        </Typography>
      )}

      {plain && (
        <Box className={`${cardClasses.section} ${cardClasses.changeSection}`}>
          <span className={cardClasses.sectionLabel}>
            {isNew ? 'What it checks' : 'Change'}
          </span>
          {plain}
        </Box>
      )}

      {isNew && !!card.applies_to?.length && (
        <Box className={cardClasses.section}>
          <Typography variant="body2">
            Applies to:{' '}
            {card.applies_to
              .map(kind => kind.charAt(0).toUpperCase() + kind.slice(1))
              .join(', ')}
          </Typography>
        </Box>
      )}

      <Box className={cardClasses.section}>
        <Box className={classes.label}>
          <span className={cardClasses.sectionLabel}>
            {isNew ? 'Rule' : 'New rule'}
          </span>
          <Tooltip title={copied ? 'Copied' : 'Copy rule'}>
            <IconButton
              size="small"
              style={{ padding: 2 }}
              aria-label="Copy rule"
              onClick={copyRule}
            >
              <FileCopyOutlinedIcon style={{ fontSize: 14 }} />
            </IconButton>
          </Tooltip>
        </Box>
        <RuleView ruleJson={card.new_rule} />
        {card.current_rule && (
          <details>
            <summary>
              <Typography variant="caption" color="textSecondary">
                Current rule
              </Typography>
            </summary>
            <RuleView ruleJson={card.current_rule} />
          </details>
        )}
      </Box>

      {textChanges.length > 0 && (
        <Box className={cardClasses.section}>
          <span className={cardClasses.sectionLabel}>Suggested text</span>
          {textChanges.map(change =>
            // The header already shows the current name.
            change.field === 'name' ? (
              <Typography key={change.field} variant="body2">
                <strong>Rename to:</strong> {change.new}
              </Typography>
            ) : (
              <Typography key={change.field} variant="body2">
                <strong>{change.label}:</strong>{' '}
                {change.old && (
                  <>
                    <s className={cardClasses.before}>{change.old}</s> →{' '}
                  </>
                )}
                {change.new}
              </Typography>
            ),
          )}
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                color="primary"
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

      <Box className={cardClasses.section}>
        {warnings.length > 0 && (
          <Box role="note" aria-label="Check before saving">
            {warnings.map(warning => (
              <Box key={warning} className={classes.line}>
                <ReportProblemOutlinedIcon
                  fontSize="small"
                  className={classes.warn}
                />
                <Typography variant="body2">{warning}</Typography>
              </Box>
            ))}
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
      </Box>

      <Box className={classes.footer}>
        {(phase.name === 'open' || phase.name === 'saving') && (
          <>
            <Box className={classes.buttons}>
              {card.valid &&
                choicesFor(card).map(choice => (
                  <Button
                    key={choice.status}
                    size="small"
                    variant={choice.primary ? 'contained' : 'outlined'}
                    className={`${buttonClasses.button} ${
                      choice.primary
                        ? buttonClasses.primary
                        : buttonClasses.outlined
                    }`}
                    disabled={phase.name === 'saving'}
                    onClick={() => save(choice.status)}
                  >
                    {choice.label}
                  </Button>
                ))}
              <Button
                size="small"
                className={`${buttonClasses.button} ${buttonClasses.borderless}`}
                disabled={phase.name === 'saving'}
                onClick={() => setPhase({ name: 'cancelled' })}
              >
                {card.valid ? 'Cancel' : 'Dismiss'}
              </Button>
            </Box>
            {card.valid && (
              <Typography variant="caption" color="textSecondary">
                {card.status === 'published'
                  ? "This check is published: saving changes every entity's score at once."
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
            Not saved. Use Copy rule to paste it into the form instead.
          </Typography>
        )}
      </Box>
    </Box>
  );
};
