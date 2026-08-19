/* global React */

function Card({ children, style, ...rest }) {
  return (
    <div {...rest} style={{
      background: '#fff',
      color: '#252525',
      borderRadius: 14,
      border: '1px solid #e5e5e5',
      boxShadow: '0 1px 2px 0 rgba(16,24,40,0.06), 0 1px 3px 0 rgba(16,24,40,0.10)',
      display: 'flex', flexDirection: 'column', gap: 24,
      padding: '24px 0',
      ...style,
    }}>{children}</div>
  );
}

function CardHeader({ children, action, style }) {
  return (
    <div style={{ padding: '0 24px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, ...style }}>
      <div style={{ minWidth: 0 }}>{children}</div>
      {action ? <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{action}</div> : null}
    </div>
  );
}

function CardTitle({ children, style }) {
  return <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.25, ...style }}>{children}</div>;
}

function CardDescription({ children, style }) {
  return <div style={{ fontSize: 13, color: '#737373', marginTop: 2, ...style }}>{children}</div>;
}

function CardContent({ children, style }) {
  return <div style={{ padding: '0 24px', ...style }}>{children}</div>;
}

function TablePageCard({ title, controls, exports = false, onExport, children, footer }) {
  function handleExport(format) {
    if (onExport) return onExport(format);
    alert(`Exporting as ${format}…`);
  }
  const ExportButton = window.ExportButton;
  const exportNodes = exports && ExportButton ? (
    <>
      <ExportButton format="PDF"  onClick={() => handleExport('PDF')} />
      <ExportButton format="XLSX" onClick={() => handleExport('XLSX')} />
    </>
  ) : null;
  return (
    <div style={{ padding: '24px', background: '#fff', minHeight: '100%' }}>
      <Card>
        <CardHeader action={<>{controls}{exportNodes}</>}>
          <CardTitle style={{ fontSize: 18 }}>{title}</CardTitle>
        </CardHeader>
        <CardContent>{children}</CardContent>
        {footer ? <div style={{ padding: '0 24px', display: 'flex', alignItems: 'center', borderTop: '1px solid #e5e5e5', paddingTop: 24 }}>{footer}</div> : null}
      </Card>
    </div>
  );
}

Object.assign(window, { Card, CardHeader, CardTitle, CardDescription, CardContent, TablePageCard });
