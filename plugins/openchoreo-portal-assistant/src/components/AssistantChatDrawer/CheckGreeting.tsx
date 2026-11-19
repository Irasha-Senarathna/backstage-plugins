import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { alpha, makeStyles } from '@material-ui/core/styles';

const useStyles = makeStyles(theme => ({
  '@keyframes greetingIn': {
    from: { opacity: 0, transform: 'translateY(6px)' },
    to: { opacity: 1, transform: 'none' },
  },
  '@keyframes wave': {
    '0%, 100%': { transform: 'rotate(0deg)' },
    '20%, 60%': { transform: 'rotate(16deg)' },
    '40%, 80%': { transform: 'rotate(-8deg)' },
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1.75),
    padding: theme.spacing(2, 2.25),
    borderRadius: 14,
    border: `1px solid ${alpha(theme.palette.primary.main, 0.35)}`,
    background: `linear-gradient(135deg, ${alpha(
      theme.palette.primary.main,
      0.22,
    )} 0%, ${alpha(theme.palette.primary.main, 0.06)} 55%, transparent 100%)`,
    animation: '$greetingIn 360ms ease-out both',
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  },
  avatar: {
    flex: '0 0 auto',
    display: 'grid',
    placeItems: 'center',
    width: 44,
    height: 44,
    borderRadius: '50%',
    fontSize: 24,
    backgroundColor: alpha(theme.palette.primary.main, 0.2),
    boxShadow: `0 0 0 4px ${alpha(theme.palette.primary.main, 0.08)}`,
  },
  hand: {
    display: 'inline-block',
    transformOrigin: '70% 70%',
    animation: '$wave 1.4s ease-in-out 300ms 1',
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  },
  text: { display: 'grid', gap: 2, minWidth: 0 },
  title: { fontWeight: 700, lineHeight: 1.3 },
  line: { color: theme.palette.text.secondary },
}));

/**
 * The first thing a new check's chat shows, the same every time: a short
 * welcome above the level picker, which stays at the top of the chat.
 */
export const CheckGreeting = () => {
  const classes = useStyles();
  return (
    <Box
      className={classes.card}
      role="note"
      aria-label="Hi, security team! Turn your security policies into checks that run on every component."
    >
      <span className={classes.avatar} aria-hidden="true">
        <span className={classes.hand}>👋</span>
      </span>
      <span className={classes.text}>
        <Typography variant="subtitle1" className={classes.title}>
          Hi, security team!
        </Typography>
        <Typography variant="body2" className={classes.line}>
          Turn your security policies into checks that run on every component.
        </Typography>
      </span>
    </Box>
  );
};
