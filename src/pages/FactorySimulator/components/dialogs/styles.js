// Dialogs render in a portal outside the page root, so they carry their own styles.
const styles = {
  warehouseContent: {
    color: '#243436',
    '& .factory-empty-results': {
      gridColumn: '1 / -1',
      margin: 0,
      padding: '24px 0',
      color: '#647477',
      fontSize: '12px',
      textAlign: 'center',
    },
  },
  warehouseItems: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
    gap: '6px',
    maxHeight: '360px',
    overflowY: 'auto',
    padding: '2px',
    '& .factory-warehouse-item': {
      display: 'grid',
      gridTemplateColumns: '24px minmax(0, 1fr)',
      alignItems: 'center',
      gap: '6px',
      minWidth: 0,
      minHeight: '36px',
      padding: '5px 6px',
      border: '1px solid #e2e7e4',
      borderRadius: '7px',
      background: '#f8faf8',
      color: '#243436',
      textAlign: 'left',
      fontSize: '11px',
      cursor: 'pointer',
      '&:hover, &.selected': { borderColor: '#176a63', background: '#e6f0eb' },
      '&:focus-visible': { outline: '2px solid #176a63', outlineOffset: '-2px' },
      '& img, & > svg': { width: '24px', height: '24px', objectFit: 'contain', display: 'block' },
      '& span': { overflowWrap: 'anywhere' },
    },
  },
}

export default styles
