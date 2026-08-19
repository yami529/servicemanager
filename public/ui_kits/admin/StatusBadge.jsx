/* global React, Icon */

const STATUS_TONES = {
  ACTIVE: 'success', COMPLETED: 'success', APPROVED: 'success', PAID: 'success', SUCCESS: 'success',
  VERIFIED: 'success', ENABLED: 'success', FULLY_APPROVED: 'success',
  USER_LOGIN: 'success', USER_UNLOCKED: 'success', ACCOUNT_UNFROZEN: 'success',
  TRANSACTION_COMPLETED: 'success',

  FAILED: 'error', REJECTED: 'error', BLOCKED: 'error', CANCELLED: 'error', EXPIRED: 'error',
  INACTIVE: 'error', DISABLED: 'error', USER_LOCKED: 'error', ERROR: 'error',
  FAILED_OTP: 'error', FAILED_CREDENTIALS: 'error',
  FAILED_DEVICE_BLOCKED: 'error', FAILED_DEVICE_PENDING: 'error',
  TRANSACTION_FAILED: 'error',

  PENDING: 'warning', PENDING_APPROVAL: 'warning', PENDING_VERIFICATION: 'warning',

  INFO: 'info',

  UNKNOWN: 'neutral', NEUTRAL: 'neutral', LOGOUT: 'neutral', DUPLICATED: 'neutral',
};

const TONE_STYLES = {
  success: { bg: '#DCFCE7', fg: '#166534', icon: 'checkCircle' },
  error:   { bg: '#FEE2E2', fg: '#991B1B', icon: 'xCircle' },
  warning: { bg: '#FEF9C3', fg: '#854D0E', icon: 'alertTriangle' },
  info:    { bg: '#DBEAFE', fg: '#1E40AF', icon: 'info' },
  neutral: { bg: '#F3F4F6', fg: '#1F2937', icon: 'clock' },
};

function toLabel(s) {
  if (!s) return '';
  return s.toString().toLowerCase().split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

function StatusBadge({ status, label, tone, size = 'sm' }) {
  const detected = tone || STATUS_TONES[String(status).toUpperCase()] || 'neutral';
  const s = TONE_STYLES[detected];
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: size === 'sm' ? '3px 10px' : '4px 12px',
      borderRadius: 9999,
      fontSize: size === 'sm' ? 12 : 13,
      fontWeight: 500,
      whiteSpace: 'nowrap',
      background: s.bg,
      color: s.fg,
      width: 'fit-content',
    }}>
      <Icon name={s.icon} size={size === 'sm' ? 13 : 14} strokeWidth={2.4} />
      {label || toLabel(status)}
    </span>
  );
}

Object.assign(window, { StatusBadge, STATUS_TONES });
