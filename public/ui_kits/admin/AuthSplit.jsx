/* global React, Button, Input, Label, Icon */

const authStyles = {
  root: { display: 'flex', height: '100vh', fontFamily: 'inherit', color: '#252525', background: '#fff' },
  left: {
    width: '50%', minWidth: 360,
    background: '#fff', padding: 24,
    display: 'flex', flexDirection: 'column', overflowY: 'auto',
  },
  brandRow: { display: 'flex', alignItems: 'center', marginBottom: 32, flexShrink: 0 },
  brandLogo: { marginRight: 16, height: 60, width: 'auto' },
  brandText: { fontSize: 22, fontWeight: 700, color: '#154E9E', margin: 0 },
  formWrap: { flex: 1, display: 'flex', flexDirection: 'column' },
  form: { margin: '0 auto', width: '100%', maxWidth: 448, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' },
  headline: { fontSize: 36, fontWeight: 700, color: '#154E9E', margin: '0 0 24px', textAlign: 'center' },
  toggleRow: { display: 'flex', gap: 8, marginBottom: 24 },
  toggle: {
    flex: 1, height: 36, padding: '0 12px',
    border: '1px solid #e5e5e5', borderRadius: 8,
    background: '#fff', color: '#252525',
    fontSize: 14, fontWeight: 500, cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    fontFamily: 'inherit',
  },
  toggleActive: { background: '#154E9E', color: '#fff', borderColor: '#154E9E' },
  field: { marginBottom: 20 },
  forgotRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  forgot: { fontSize: 14, color: '#154E9E', fontWeight: 600, textDecoration: 'none' },
  submit: {
    width: '100%', height: 'auto', padding: '12px 24px',
    background: '#f59e0b', color: '#fff',
    border: 'none', borderRadius: 9999,
    fontSize: 18, fontWeight: 600, fontFamily: 'inherit',
    cursor: 'pointer', boxShadow: '0 10px 15px -3px rgba(245,158,11,0.30), 0 4px 6px -2px rgba(245,158,11,0.10)',
    transition: 'all 200ms',
  },
  footer: {
    marginTop: 32, paddingTop: 24, borderTop: '1px solid #e5e5e5',
    display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16,
    fontSize: 12, color: '#737373', flexShrink: 0,
  },
  footerLink: { color: '#737373', textDecoration: 'none' },
  right: { width: '50%', position: 'relative', overflow: 'hidden' },
  rightImage: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' },
  rightOverlay: { position: 'absolute', inset: 0, background: 'rgba(21,78,158,0.70)' },
  rightContent: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', textAlign: 'center', padding: '0 48px' },
  rightTitle: { fontSize: 36, fontWeight: 300, margin: 0, lineHeight: 1.1, marginBottom: 8 },
  rightStrong: { fontSize: 48, fontWeight: 700, margin: 0, lineHeight: 1.05, marginBottom: 4 },
};

function AuthSplit({ onSubmit }) {
  const [mode, setMode] = React.useState('password');
  const [email, setEmail] = React.useState('mphatso.banda@fdh.com');
  const [password, setPassword] = React.useState('•••••••••');
  const [loading, setLoading] = React.useState(false);

  function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => { setLoading(false); onSubmit && onSubmit({ email }); }, 650);
  }

  return (
    <div style={authStyles.root}>
      <div style={authStyles.left}>
        <div style={authStyles.brandRow}>
          <img src="/images/logo/BLUE PNG/FDH LOGO-06.png" alt="FDH Bank" style={authStyles.brandLogo} />
          <h1 style={authStyles.brandText}>FDH Bank</h1>
        </div>

        <div style={authStyles.formWrap}>
          <form style={authStyles.form} onSubmit={handleSubmit}>
            <h2 style={authStyles.headline}>Sign In</h2>

            <div style={authStyles.toggleRow}>
              <button
                type="button"
                onClick={() => setMode('password')}
                style={{ ...authStyles.toggle, ...(mode === 'password' ? authStyles.toggleActive : null) }}
              >Password</button>
              <button
                type="button"
                onClick={() => setMode('passkey')}
                style={{ ...authStyles.toggle, ...(mode === 'passkey' ? authStyles.toggleActive : null) }}
              ><Icon name="key" size={14} />Passkey</button>
            </div>

            {mode === 'password' ? (
              <>
                <div style={authStyles.field}>
                  <Label htmlFor="email">Email Address</Label>
                  <Input id="email" type="email" placeholder="Enter your email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ height: 44 }} />
                </div>
                <div style={authStyles.field}>
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ height: 44 }} />
                </div>

                <div style={authStyles.forgotRow}>
                  <a href="#" style={authStyles.forgot} onClick={(e) => e.preventDefault()}>Forgot your password?</a>
                </div>

                <button type="submit" style={authStyles.submit} disabled={loading}>
                  {loading ? 'Logging in...' : 'Log in →'}
                </button>
              </>
            ) : (
              <div style={{ border: '1px dashed #e5e5e5', borderRadius: 12, padding: 32, textAlign: 'center', color: '#737373' }}>
                <Icon name="key" size={28} style={{ color: '#154E9E', marginBottom: 12 }} />
                <div style={{ fontSize: 14, color: '#252525', fontWeight: 500, marginBottom: 4 }}>Use a passkey to sign in</div>
                <div style={{ fontSize: 13 }}>Your device will prompt you to confirm.</div>
                <button
                  onClick={() => onSubmit && onSubmit({ email: 'passkey@fdh.com' })}
                  style={{ ...authStyles.submit, marginTop: 18 }}
                >Continue →</button>
              </div>
            )}
          </form>

          <div style={authStyles.footer}>
            <a href="#" style={authStyles.footerLink} onClick={(e) => e.preventDefault()}>Terms &amp; Conditions</a>
            <span style={{ opacity: 0.4 }}>•</span>
            <a href="#" style={authStyles.footerLink} onClick={(e) => e.preventDefault()}>Privacy Policy</a>
          </div>
        </div>
      </div>

      <div style={authStyles.right}>
        <img src="/images/backgrounds/login.jpg" alt="FDH Bank Building" style={authStyles.rightImage} />
        <div style={authStyles.rightOverlay}></div>
        <div style={authStyles.rightContent}>
          <div>
            <h1 style={authStyles.rightTitle}>Welcome to</h1>
            <h1 style={authStyles.rightStrong}>FDH Bank</h1>
            <h1 style={authStyles.rightStrong}>Admin Panel</h1>
          </div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { AuthSplit });
