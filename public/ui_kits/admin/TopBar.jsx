/* global React, Icon */

function TopBar({ title, user = 'Mphatso Banda', role = 'Administrator' }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
      padding: '10px 24px',
      background: '#fff',
      borderBottom: '1px solid #e5e5e5',
      flexShrink: 0,
      height: 56,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <button style={{
          width: 36, height: 36, borderRadius: 9999, border: 'none', background: 'transparent',
          color: '#737373', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          position: 'relative',
        }}>
          <Icon name="bell" size={18} />
          <span style={{ position: 'absolute', top: 7, right: 8, width: 7, height: 7, background: '#dc2626', borderRadius: 9999 }}></span>
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ textAlign: 'right', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#252525' }}>{user}</div>
            <div style={{ fontSize: 11, color: '#737373' }}>{role}</div>
          </div>
          <div style={{
            width: 36, height: 36, borderRadius: 9999, background: '#154E9E', color: '#fff',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 600,
          }}>{user.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()}</div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { TopBar });
