/* global React, Icon, Button */

const TONE_VARIANT = { blue: 'blue', red: 'red', yellow: 'yellow' };

const VERB_TONE = {
  view: 'blue', details: 'blue', edit: 'blue', approve: 'blue', enable: 'blue', verify: 'blue', resend: 'blue',
  delete: 'red', reject: 'red', block: 'red', cancel: 'red', revoke: 'red', disable: 'red', deny: 'red',
  freeze: 'yellow', unfreeze: 'yellow', warn: 'yellow', flag: 'yellow', hold: 'yellow', release: 'yellow',
};
const VERB_ICON = {
  view: 'eye', details: 'eye', edit: 'pencil', approve: 'check', verify: 'check',
  delete: 'trash', reject: 'close', block: 'close', cancel: 'close', revoke: 'close', deny: 'close',
  freeze: 'clock', unfreeze: 'refresh', warn: 'alertTriangle', flag: 'alertTriangle',
  enable: 'check', disable: 'close', resend: 'refresh', hold: 'clock', release: 'refresh',
};

function inferToneAndIcon(action) {
  const key = (action.label || '').toLowerCase();
  const tone = action.tone || VERB_TONE[key] || 'blue';
  const icon = action.icon || VERB_ICON[key];
  return { tone, icon };
}

function RowActions({ actions = [], maxVisible = 3 }) {
  const list = actions.filter(Boolean);
  if (list.length === 0) return null;

  const visible = list.slice(0, list.length > maxVisible ? maxVisible - 1 : maxVisible);
  const overflow = list.length > maxVisible ? list.slice(maxVisible - 1) : [];

  return (
    <div style={{ display: 'inline-flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
      {visible.map((a, i) => {
        const { tone, icon } = inferToneAndIcon(a);
        return (
          <Button
            key={i}
            variant={TONE_VARIANT[tone] || 'blue'}
            size="sm"
            icon={icon}
            onClick={a.onClick}
            disabled={a.disabled}
          >
            {a.label}
          </Button>
        );
      })}
      {overflow.length > 0 ? <MoreMenu actions={overflow} /> : null}
    </div>
  );
}

function MoreMenu({ actions }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  React.useEffect(() => {
    function onDoc(e) {
      if (open && ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <Button
        variant="outline"
        size="sm"
        icon="more"
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
      >
        More
      </Button>
      {open ? (
        <div
          role="menu"
          style={{
            position: 'absolute', top: 'calc(100% + 4px)', right: 0,
            zIndex: 20,
            background: '#fff',
            border: '1px solid #e5e5e5',
            borderRadius: 10,
            boxShadow: '0 10px 15px -3px rgba(16,24,40,0.10), 0 4px 6px -2px rgba(16,24,40,0.05)',
            minWidth: 180,
            padding: 4,
            display: 'flex', flexDirection: 'column',
          }}
        >
          {actions.map((a, i) => {
            const { tone, icon } = inferToneAndIcon(a);
            const color = tone === 'red' ? '#dc2626' : tone === 'yellow' ? '#b45309' : '#252525';
            return (
              <MenuItem
                key={i}
                color={color}
                tone={tone}
                onClick={() => { setOpen(false); a.onClick && a.onClick(); }}
                disabled={a.disabled}
              >
                {icon ? <Icon name={icon} size={14} /> : null}
                <span>{a.label}</span>
              </MenuItem>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({ children, onClick, color, tone, disabled }) {
  const [hover, setHover] = React.useState(false);
  const bg = !hover ? 'transparent'
    : tone === 'red' ? 'rgba(220,38,38,0.08)'
    : tone === 'yellow' ? 'rgba(245,158,11,0.10)'
    : 'rgba(21,78,158,0.08)';
  return (
    <button
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '8px 10px',
        background: bg,
        border: 'none', borderRadius: 6,
        color, fontFamily: 'inherit', fontSize: 13, fontWeight: 500,
        textAlign: 'left', cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  );
}

Object.assign(window, { RowActions, MoreMenu });
