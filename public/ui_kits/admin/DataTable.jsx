/* global React, Icon, Button, SearchInput */

const dtStyles = {
  toolbar: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'nowrap' },
  table: { width: '100%', borderCollapse: 'collapse', captionSide: 'bottom', fontSize: 14, color: '#252525' },
  th: {
    height: 40, padding: '0 8px',
    textAlign: 'left', verticalAlign: 'middle',
    fontWeight: 500, fontSize: 12,
    color: '#252525',
    textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap',
    borderBottom: '1px solid #e5e5e5',
  },
  td: {
    padding: '12px 8px', verticalAlign: 'middle',
    whiteSpace: 'nowrap', borderBottom: '1px solid #e5e5e5',
    fontSize: 14,
  },
  pageFooter: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 16, fontSize: 13, color: '#737373',
  },
  exportBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    height: 32, padding: '0 10px',
    background: '#fff', color: '#252525',
    border: '1px solid #e5e5e5', borderRadius: 8,
    fontSize: 13, fontWeight: 500, fontFamily: 'inherit',
    cursor: 'pointer',
    boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)',
    transition: 'all 150ms',
  },
};

function ExportButton({ format, onClick }) {
  const [hover, setHover] = React.useState(false);
  const color = format === 'PDF' ? '#dc2626' : format === 'XLSX' ? '#059669' : '#154E9E';
  return (
    <button
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onClick}
      style={{
        ...dtStyles.exportBtn,
        background: hover ? color : '#fff',
        color: hover ? '#fff' : color,
        borderColor: color,
      }}
      title={`Export as ${format}`}
    >
      <Icon name={format === 'PDF' ? 'fileText' : 'fileCheck'} size={13} />
      {format}
    </button>
  );
}

function DataTable({ columns, data, searchableKeys = [], searchPlaceholder = 'Search…', showRowNumbers = true, pageSize = 10, filters, exports = false, onExport }) {
  const [q, setQ] = React.useState('');
  const filtered = React.useMemo(() => {
    if (!q.trim()) return data;
    const needle = q.trim().toLowerCase();
    return data.filter((r) =>
      searchableKeys.some((k) => String(r[k] || '').toLowerCase().includes(needle))
    );
  }, [q, data, searchableKeys]);

  const pageRows = filtered.slice(0, pageSize);

  function handleExport(format) {
    if (onExport) return onExport(format, filtered);
    alert(`Exporting ${filtered.length} record(s) as ${format}…`);
  }

  return (
    <div>
      <div style={dtStyles.toolbar}>
        <div style={{ flex: '0 1 260px', minWidth: 180 }}>
          <SearchInput placeholder={searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', maxWidth: 'none' }} />
        </div>
        {filters ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginLeft: 'auto', justifyContent: 'flex-end' }}>
            {filters}
          </div>
        ) : null}
      </div>

      <div style={{ width: '100%', overflowX: 'auto' }}>
        <table style={dtStyles.table}>
          <thead>
            <tr>
              {showRowNumbers ? <th style={{ ...dtStyles.th, width: 36 }}>#</th> : null}
              {columns.map((c) => (
                <th
                  key={c.id}
                  style={{
                    ...dtStyles.th,
                    textAlign: c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left',
                  }}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (showRowNumbers ? 1 : 0)} style={{ ...dtStyles.td, textAlign: 'center', padding: '32px 8px', color: '#737373' }}>
                  No records match this search.
                </td>
              </tr>
            ) : pageRows.map((row, idx) => (
              <Row key={row.id || idx} row={row} columns={columns} idx={idx + 1} showRowNumbers={showRowNumbers} />
            ))}
          </tbody>
        </table>
      </div>

      <div style={dtStyles.pageFooter}>
        <div>Showing {Math.min(filtered.length, pageSize)} of {filtered.length}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button variant="outline" size="sm" disabled>← Previous</Button>
          <span style={{ padding: '0 6px' }}>Page 1 of {Math.max(1, Math.ceil(filtered.length / pageSize))}</span>
          <Button variant="outline" size="sm" disabled>Next →</Button>
        </div>
      </div>
    </div>
  );
}

function Row({ row, columns, idx, showRowNumbers }) {
  const [hover, setHover] = React.useState(false);
  return (
    <tr
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ background: hover ? '#fafafa' : '#fff', transition: 'background 120ms' }}
    >
      {showRowNumbers ? <td style={{ ...dtStyles.td, color: '#737373', fontVariantNumeric: 'tabular-nums' }}>{idx}</td> : null}
      {columns.map((c) => (
        <td
          key={c.id}
          style={{
            ...dtStyles.td,
            textAlign: c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left',
            fontFamily: c.mono ? '"Geist Mono", ui-monospace, monospace' : 'inherit',
            fontVariantNumeric: c.align === 'right' ? 'tabular-nums' : 'normal',
          }}
        >
          {c.cell ? c.cell(row) : row[c.id]}
        </td>
      ))}
    </tr>
  );
}

Object.assign(window, { DataTable, ExportButton });
