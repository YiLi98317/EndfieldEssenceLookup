// Page-wide tokens, typography, and the three-region workspace grid.
// Region-specific rules live next to their components in components/*/styles.js.
const styles = {
  page: {
    '--factory-accent': '#176a63',
    '--factory-border': '#dce3e4',
    color: '#243436',
    height: '100%',
    minHeight: 0,
    overflow: 'hidden',
    '& h2, & h3, & p': {
      margin: '0',
    },
    '& h2': {
      fontSize: 'clamp(24px, 3vw, 32px)',
      letterSpacing: '-1px',
      margin: '4px 0',
    },
    '& h3': {
      fontSize: '16px',
      fontWeight: '650',
    },
    '& p': {
      color: '#647477',
      fontSize: '12px',
      lineHeight: '1.6',
    },
    '& h3 span': {
      color: '#758588',
      fontSize: '12px',
      fontWeight: '400',
      marginLeft: '8px',
      whiteSpace: 'nowrap',
    },
    '& .factory-panel': {
      border: '1px solid var(--factory-border)',
      borderRadius: '12px',
      background: '#fff',
      overflow: 'hidden',
    },
    '& .factory-workspace': {
      display: 'grid',
      gridTemplateColumns: 'clamp(210px, 18vw, 280px) minmax(0, 1fr) clamp(220px, 20vw, 300px)',
      gap: '12px',
      alignItems: 'stretch',
      height: '100%',
      minHeight: 0,
    },
    '@media (max-width: 1100px)': {
      '& h2': { fontSize: '24px' },
    },
    '@media (max-width: 700px)': {
      '& .factory-workspace': {
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gridTemplateRows: 'minmax(0, 1fr) minmax(0, 1fr)',
        gap: '8px',
      },
      '& .factory-land': { gridColumn: '1 / -1', gridRow: 1 },
      '& .factory-sidebar': { gridColumn: 1, gridRow: 2 },
      '& .factory-catalog': { gridColumn: 2, gridRow: 2 },
    },
  },
}

export default styles
