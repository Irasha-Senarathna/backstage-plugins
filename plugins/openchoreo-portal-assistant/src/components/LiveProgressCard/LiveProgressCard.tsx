import { useEffect, useState } from 'react';
import Box from '@material-ui/core/Box';
import CircularProgress from '@material-ui/core/CircularProgress';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import CheckIcon from '@material-ui/icons/Check';
import type { DryRunResult } from '../../api/PortalAssistantApi';
import { useCardStyles } from '../AgentUi/cardStyles';
import { LineView } from '../AgentUi/ReplyCard';
import { ResultChip } from '../AgentUi/TestCard';

const useStyles = makeStyles(theme => ({
  steps: { listStyle: 'none', margin: 0 },
  step: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    color: theme.palette.text.secondary,
  },
  current: { fontWeight: 600, color: theme.palette.text.primary },
  spinner: { color: theme.palette.primary.main },
  done: { color: theme.palette.success.main },
  resultHead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(1),
  },
}));

/** Whole seconds since `startedAt`, ticking once a second until `stopped`. */
const useSeconds = (startedAt: number, stopped: boolean) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (stopped) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [stopped]);
  return Math.max(0, Math.round((now - startedAt) / 1000));
};

/**
 * What a check authoring turn is doing while its reply is held back: each
 * step the agent reported (a tool_call's activeForm, newest last), the time
 * so far, and a dry-run's result as soon as it came back, in its test
 * card's words. It is drawn like the agent's cards, so the reply's card can
 * take its place without a change of style. `ready` once the reply has
 * arrived: every step is done and the time stops.
 */
export const LiveProgressCard = ({
  steps,
  result,
  startedAt,
  ready = false,
  title: busyTitle = 'Working on it',
  status = 'Thinking',
}: {
  steps: string[];
  result?: DryRunResult;
  startedAt: number;
  ready?: boolean;
  /** The title while working; any request, not only a check. */
  title?: string;
  /** What it says before any step is reported. */
  status?: string;
}) => {
  const cardClasses = useCardStyles();
  const classes = useStyles();
  const seconds = useSeconds(startedAt, ready);
  const title = ready ? 'Ready' : busyTitle;
  return (
    <Box className={cardClasses.card} role="status" aria-label={title}>
      <Box className={cardClasses.head}>
        <span className={cardClasses.icon} aria-hidden="true">
          {ready ? (
            <CheckIcon />
          ) : (
            <CircularProgress size={14} thickness={5} color="inherit" />
          )}
        </span>
        <Typography variant="body2" className={cardClasses.title}>
          {title}
        </Typography>
        <Typography variant="caption" className={cardClasses.subtitle}>
          {ready ? (
            `Took ${seconds}s`
          ) : (
            <>
              {steps[steps.length - 1] ?? status}
              <span aria-hidden="true"> · {seconds}s</span>
            </>
          )}
        </Typography>
      </Box>
      {steps.length > 0 && (
        <Box
          component="ol"
          className={`${cardClasses.section} ${classes.steps}`}
        >
          {steps.map((step, i) => {
            const current = !ready && i === steps.length - 1;
            return (
              <li key={i} className={classes.step}>
                {current ? (
                  <CircularProgress
                    size={14}
                    thickness={5}
                    className={classes.spinner}
                    aria-label="In progress"
                  />
                ) : (
                  <CheckIcon
                    fontSize="small"
                    className={classes.done}
                    titleAccess="Done"
                  />
                )}
                <Typography
                  variant="body2"
                  component="span"
                  className={current ? classes.current : undefined}
                >
                  {step}
                </Typography>
              </li>
            );
          })}
        </Box>
      )}
      {result && (
        <>
          <Box className={cardClasses.section}>
            <Box className={classes.resultHead}>
              <span className={cardClasses.sectionLabel}>
                Test on {result.title}
              </span>
              <ResultChip status={result.status} />
            </Box>
            <Typography variant="body2">{result.summary}</Typography>
          </Box>
          {result.sections.map(section => (
            <Box key={section.label} className={cardClasses.section}>
              <span className={cardClasses.sectionLabel}>{section.label}</span>
              {section.lines.map(line => (
                <LineView
                  key={line.label}
                  label={line.label}
                  value={line.value}
                />
              ))}
            </Box>
          ))}
        </>
      )}
    </Box>
  );
};
