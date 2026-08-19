/* global React, Icon */

function StatsCard({ label, value, icon, color = '#f59e0b', pending, completed, onClick }) {
  const [hover, setHover] = React.useState(false);
  const display = typeof value === 'number' ? value.toLocaleString() : value;
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onClick}
      style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e5e5e5',
        padding: 24,
        boxShadow: hover
          ? '0 10px 15px -3px rgba(16,24,40,0.10), 0 4px 6px -2px rgba(16,24,40,0.05)'
          : '0 1px 2px 0 rgba(16,24,40,0.06), 0 1px 3px 0 rgba(16,24,40,0.10)',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'all 300ms cubic-bezier(0.4,0,0.2,1)',
        transform: hover && onClick ? 'scale(1.03)' : 'scale(1)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 500, color: '#737373' }}>{label}</h3>
        <div style={{
          background: color, color: '#fff', width: 36, height: 36, borderRadius: 9999,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'transform 300ms cubic-bezier(0.4,0,0.2,1)',
          transform: hover ? 'rotate(12deg)' : 'rotate(0deg)',
        }}>
          <Icon name={icon} size={18} />
        </div>
      </div>
      <div style={{ fontSize: 24, fontWeight: 700, color: '#252525', lineHeight: 1.1 }}>
        {display}
        {pending != null ? <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 400, color: '#ca8a04' }}>({pending} pending)</span> : null}
        {completed != null ? <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 400, color: '#059669' }}>({completed.toLocaleString()} completed)</span> : null}
      </div>
    </div>
  );
}

Object.assign(window, { StatsCard });
