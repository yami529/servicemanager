/* global React, Icon */

const inputStyles = {
  field: {
    width: '100%', boxSizing: 'border-box',
    height: '36px', padding: '0 12px',
    border: '1px solid #e5e5e5', borderRadius: '8px',
    background: '#fff', color: '#252525',
    fontFamily: 'inherit', fontSize: '14px',
    boxShadow: '0 1px 2px 0 rgba(16,24,40,0.05)',
    outline: 'none', transition: 'box-shadow 150ms, border-color 150ms',
  },
  fieldFocus: {
    borderColor: '#a3a3a3',
    boxShadow: '0 0 0 3px rgba(163,163,163,0.35), 0 1px 2px 0 rgba(16,24,40,0.05)',
  },
  label: {
    display: 'block', fontSize: '14px', fontWeight: 500,
    color: '#252525', marginBottom: '8px',
  },
  select: {
    appearance: 'none', paddingRight: '36px',
    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 24 24' fill='none' stroke='%23737373' stroke-width='2' xmlns='http://www.w3.org/2000/svg'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 10px center',
    backgroundSize: '14px',
  },
  searchWrap: {
    position: 'relative', display: 'inline-block',
  },
  searchIcon: {
    position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
    color: '#737373', pointerEvents: 'none',
  },
};

function Label({ children, htmlFor, style }) {
  return <label htmlFor={htmlFor} style={{ ...inputStyles.label, ...style }}>{children}</label>;
}

function Input({ style, onFocus, onBlur, ...rest }) {
  const [focus, setFocus] = React.useState(false);
  return (
    <input
      {...rest}
      onFocus={(e) => { setFocus(true); onFocus && onFocus(e); }}
      onBlur={(e) => { setFocus(false); onBlur && onBlur(e); }}
      style={{
        ...inputStyles.field,
        ...(focus ? inputStyles.fieldFocus : null),
        ...style,
      }}
    />
  );
}

function Select({ children, style, onFocus, onBlur, ...rest }) {
  const [focus, setFocus] = React.useState(false);
  return (
    <select
      {...rest}
      onFocus={(e) => { setFocus(true); onFocus && onFocus(e); }}
      onBlur={(e) => { setFocus(false); onBlur && onBlur(e); }}
      style={{
        ...inputStyles.field,
        ...inputStyles.select,
        ...(focus ? inputStyles.fieldFocus : null),
        ...style,
      }}
    >
      {children}
    </select>
  );
}

function SearchInput({ placeholder = 'Search…', style, value, onChange }) {
  return (
    <div style={{ ...inputStyles.searchWrap, width: '100%', maxWidth: 360, ...style }}>
      <span style={inputStyles.searchIcon}><Icon name="search" size={14} /></span>
      <Input
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        style={{ paddingLeft: '32px' }}
      />
    </div>
  );
}

Object.assign(window, { Input, Label, Select, SearchInput });
