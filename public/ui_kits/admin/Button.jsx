/* global React, Icon */

const buttonStyles = {
  base: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    gap: '8px', whiteSpace: 'nowrap',
    fontFamily: 'inherit', fontSize: '14px', fontWeight: 500,
    borderRadius: '8px', border: '1px solid transparent',
    cursor: 'pointer', transition: 'all 200ms cubic-bezier(0.4,0,0.2,1)',
    height: '36px', padding: '0 16px',
    outline: 'none', userSelect: 'none',
  },
  sm:   { height: '32px', padding: '0 12px', fontSize: '13px', gap: '6px' },
  lg:   { height: '40px', padding: '0 24px' },
  icon: { width: '36px', height: '36px', padding: 0 },
};

const variants = {
  default:     { background: '#154E9E', color: '#fff' },
  defaultH:    { background: 'rgba(21,78,158,0.9)' },
  secondary:   { background: '#f7f7f7', color: '#252525' },
  secondaryH:  { background: 'rgba(247,247,247,0.7)' },
  outline:     { background: '#fff', borderColor: '#e5e5e5', color: '#252525', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  outlineH:    { background: '#f7f7f7' },
  ghost:       { background: 'transparent', color: '#252525' },
  ghostH:      { background: '#f7f7f7' },
  destructive: { background: '#dc2626', color: '#fff' },
  destructiveH:{ background: 'rgba(220,38,38,0.9)' },
  link:        { background: 'transparent', color: '#154E9E', padding: 0, height: 'auto', textUnderlineOffset: '4px' },

  view:    { background: '#fff', borderColor: '#154E9E', color: '#154E9E', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  viewH:   { background: '#154E9E', color: '#fff', borderColor: '#154E9E' },
  edit:    { background: '#fff', borderColor: '#154E9E', color: '#154E9E', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  editH:   { background: '#154E9E', color: '#fff', borderColor: '#154E9E' },
  approve: { background: '#fff', borderColor: '#154E9E', color: '#154E9E', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  approveH:{ background: '#154E9E', color: '#fff', borderColor: '#154E9E' },
  blue:    { background: '#fff', borderColor: '#154E9E', color: '#154E9E', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  blueH:   { background: '#154E9E', color: '#fff', borderColor: '#154E9E' },

  reject:  { background: '#fff', borderColor: '#dc2626', color: '#dc2626', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  rejectH: { background: '#dc2626', color: '#fff', borderColor: '#dc2626' },
  delete:  { background: '#fff', borderColor: '#dc2626', color: '#dc2626', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  deleteH: { background: '#dc2626', color: '#fff', borderColor: '#dc2626' },
  red:     { background: '#fff', borderColor: '#dc2626', color: '#dc2626', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  redH:    { background: '#dc2626', color: '#fff', borderColor: '#dc2626' },

  warning: { background: '#fff', borderColor: '#f59e0b', color: '#f59e0b', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  warningH:{ background: '#f59e0b', color: '#fff', borderColor: '#f59e0b' },
  yellow:  { background: '#fff', borderColor: '#f59e0b', color: '#f59e0b', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  yellowH: { background: '#f59e0b', color: '#fff', borderColor: '#f59e0b' },

  submit:  { background: '#f59e0b', color: '#fff', borderColor: '#f59e0b' },
  submitH: { background: '#d97706', color: '#fff', borderColor: '#d97706' },

  success: { background: '#fff', borderColor: '#059669', color: '#059669', boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)' },
  successH:{ background: '#059669', color: '#fff', borderColor: '#059669' },
};

const VARIANT_ICONS = {
  view: 'eye', edit: 'pencil', delete: 'trash',
  approve: 'check', reject: 'close', create: 'plus',
};

function Button({ variant = 'default', size = 'default', icon, children, style, ...rest }) {
  const [hover, setHover] = React.useState(false);
  const variantStyle = variants[variant] || variants.default;
  const hoverKey = variant + 'H';
  const hoverStyle = hover && variants[hoverKey] ? variants[hoverKey] : null;
  const autoIcon = !icon && VARIANT_ICONS[variant] ? VARIANT_ICONS[variant] : null;

  return (
    <button
      {...rest}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        ...buttonStyles.base,
        ...(size === 'sm' ? buttonStyles.sm : null),
        ...(size === 'lg' ? buttonStyles.lg : null),
        ...(size === 'icon' ? buttonStyles.icon : null),
        ...variantStyle,
        ...hoverStyle,
        ...style,
      }}
    >
      {icon ? <Icon name={icon} size={size === 'sm' ? 13 : 14} /> : null}
      {!icon && autoIcon ? <Icon name={autoIcon} size={size === 'sm' ? 13 : 14} /> : null}
      {children}
    </button>
  );
}

Object.assign(window, { Button });
