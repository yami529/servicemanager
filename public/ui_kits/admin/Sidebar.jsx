/* global React, Icon, NAV_SECTIONS */

const sidebarStyles = {
  root: {
    background: '#154E9E',
    color: '#fff',
    width: 256,
    minWidth: 256,
    height: '100vh',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
    paddingBottom: 12,
    fontFamily: 'inherit',
    overflow: 'hidden',
  },
  header: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 16px 0',
  },
  logo: { width: '85%', maxWidth: 180, height: 'auto', marginBottom: 12 },
  wordmark: { color: '#fff', fontSize: 13, fontWeight: 600, letterSpacing: '0.18em', marginBottom: 16 },
  rule: { width: '100%', height: 2, background: '#f59e0b', marginBottom: 16, borderRadius: 1 },
  nav: { flex: 1, overflowY: 'auto', padding: '0 8px 8px', display: 'flex', flexDirection: 'column', gap: 4 },
  langBtn: {
    background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer',
    height: 32, padding: '0 8px',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    width: 'calc(100% - 16px)', margin: '8px 8px 0',
    borderRadius: 6, fontSize: 12, fontFamily: 'inherit',
  },
  sectionHdr: {
    background: 'transparent', border: 'none', color: '#fff',
    width: '100%', padding: '8px 8px',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em',
    cursor: 'pointer', borderRadius: 6, fontFamily: 'inherit',
    opacity: 0.85,
    transition: 'background 200ms',
  },
  item: {
    display: 'flex', alignItems: 'center', gap: 8,
    background: 'transparent', border: 'none', color: '#fff',
    width: 'calc(100% - 12px)', marginLeft: 12,
    padding: '7px 10px', borderRadius: 6,
    fontSize: 13, fontWeight: 500, fontFamily: 'inherit',
    cursor: 'pointer', textAlign: 'left',
    transition: 'all 300ms cubic-bezier(0.4,0,0.2,1)',
  },
  dashItem: {
    display: 'flex', alignItems: 'center', gap: 8,
    background: 'transparent', border: 'none', color: '#fff',
    width: '100%', padding: '7px 10px',
    borderRadius: 6, fontSize: 13, fontWeight: 500,
    cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
    transition: 'all 300ms cubic-bezier(0.4,0,0.2,1)',
  },
  footer: {
    borderTop: '1px solid rgba(255,255,255,0.2)',
    padding: '12px 8px', display: 'flex', flexDirection: 'column', gap: 4,
  },
};

function NavItem({ icon, label, active, onClick, indent = true }) {
  const [hover, setHover] = React.useState(false);
  const styleFinal = {
    ...(indent ? sidebarStyles.item : sidebarStyles.dashItem),
    background: active ? '#1e62c7' : (hover ? 'rgba(30,98,199,0.20)' : 'transparent'),
    transform: hover && !active ? 'translateX(4px)' : 'translateX(0)',
  };
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={styleFinal}
    >
      <Icon name={icon} size={16} style={{ color: '#f59e0b' }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{label}</span>
    </button>
  );
}

function SectionHeader({ icon, label, isOpen, onToggle }) {
  const [hover, setHover] = React.useState(false);
  return (
    <button
      onClick={onToggle}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ ...sidebarStyles.sectionHdr, background: hover ? 'rgba(30,98,199,0.20)' : 'transparent' }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name={icon} size={16} style={{ color: '#f59e0b' }} />
        <span>{label}</span>
      </span>
      <Icon
        name="chevron"
        size={14}
        style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 200ms', opacity: 0.7 }}
      />
    </button>
  );
}

function Sidebar({ current, onNavigate, onLogout, locale = 'EN', user = 'Mphatso Banda' }) {
  const initiallyOpen = React.useMemo(() => {
    const o = {};
    for (const s of NAV_SECTIONS) {
      o[s.id] = s.items.some((it) => it.href === current);
    }
    if (!Object.values(o).some(Boolean)) o.mobileBanking = true;
    return o;
  }, []);
  const [open, setOpen] = React.useState(initiallyOpen);

  React.useEffect(() => {
    setOpen((prev) => {
      const next = { ...prev };
      for (const s of NAV_SECTIONS) {
        if (s.items.some((it) => it.href === current) && !next[s.id]) {
          next[s.id] = true;
        }
      }
      return next;
    });
  }, [current]);

  function toggle(id) {
    setOpen((p) => ({ ...p, [id]: !p[id] }));
  }

  return (
    <aside style={sidebarStyles.root}>
      <div style={sidebarStyles.header}>
        <img src="/images/logo/whitelogo.svg" alt="FDH Bank" style={sidebarStyles.logo} />
        <div style={sidebarStyles.wordmark}>FDH BANK</div>
        <div style={sidebarStyles.rule}></div>
      </div>

      <nav style={sidebarStyles.nav}>
        <button style={sidebarStyles.langBtn}
          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(30,98,199,0.20)')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="globe" size={13} />
            <span>{locale === 'PT' ? 'Portuguese' : 'English'}</span>
          </span>
          <Icon name="chevron" size={12} style={{ opacity: 0.6 }} />
        </button>

        <div style={{ height: 8 }} />
        <NavItem icon="dashboard" label="Dashboard" active={current === 'dashboard'} onClick={() => onNavigate('dashboard')} indent={false} />

        {NAV_SECTIONS.map((section) => {
          const isOpen = open[section.id];
          const sectionActive = section.items.some((it) => it.href === current);
          return (
            <div key={section.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <SectionHeader icon={section.icon} label={section.label} isOpen={isOpen} onToggle={() => toggle(section.id)} />
              {(isOpen || sectionActive) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {section.items.map((item) => (
                    <NavItem
                      key={item.href}
                      icon={item.icon}
                      label={item.label}
                      active={current === item.href}
                      onClick={() => onNavigate(item.href)}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div style={sidebarStyles.footer}>
        <NavItem icon="user" label="Profile" active={current === 'profile'} onClick={() => onNavigate('profile')} indent={false} />
        <NavItem icon="logout" label="Log out" onClick={onLogout} indent={false} />
      </div>
    </aside>
  );
}

Object.assign(window, { Sidebar });
