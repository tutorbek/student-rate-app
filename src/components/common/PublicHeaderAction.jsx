import React from 'react';
import './PublicHeader.css';

export default function PublicHeaderAction({ children, back = false, href, onClick }) {
  const Tag = href ? 'a' : 'button';
  return (
    <Tag className="public-header-action" href={href} onClick={onClick} type={href ? undefined : 'button'}>
      {back && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7" /></svg>}
      <span>{children}</span>
      {!back && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7" /></svg>}
    </Tag>
  );
}
