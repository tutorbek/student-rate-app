import React, { useEffect, useId, useRef, useState } from 'react';
import { getLandingText } from '../../constants/landingTranslations';
import PublicHeaderAction from './PublicHeaderAction';

const sections = [
  ['imkoniyatlar', 'nav_sec_modules'],
  ['narx', 'nav_sec_pricing'],
  ['savollar', 'nav_sec_faq'],
  ['aloqa', 'nav_sec_contact'],
];

export default function PublicHeader({ lang, onSelectLang, login = false, onNavigate }) {
  const [open, setOpen] = useState(false);
  const language = useRef(null);
  const trigger = useRef(null);
  const menuId = useId();
  const t = key => getLandingText(key, lang);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!language.current?.contains(event.target)) setOpen(false); };
    const escape = event => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const navigateSection = (event, id) => {
    event.preventDefault();
    if (login) onNavigate?.();
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (!target) return;
      const height = document.querySelector('.public-header')?.getBoundingClientRect().height || 0;
      window.scrollTo({ top: id === 'top' ? 0 : Math.max(0, target.getBoundingClientRect().top + window.scrollY - height), behavior: 'instant' });
    });
  };
  return (
    <header className="nav public-header" data-scene="nav">
      <div className="public-header-inner">
        <a className="public-header-brand" href="#top" onClick={event => navigateSection(event, 'top')} aria-label="EPCHIL COM">
          <img src="/apple-touch-icon.png" width="28" height="28" alt="" />
          <span>EPCHIL</span><span className="public-header-badge">COM</span>
        </a>
        <nav className="public-header-links" aria-label="Asosiy bo‘limlar">
          {sections.map(([id, key]) => <a key={id} href={`#${id}`} onClick={event => navigateSection(event, id)}>{t(key)}</a>)}
        </nav>
        <div className="public-header-actions">
          <div className="public-header-language" ref={language}>
            <button ref={trigger} type="button" className="public-header-language-trigger" aria-label="Tilni tanlash / Выбор языка / Select language" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(!open)}>
              {lang.toUpperCase()}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            {open && <div className="public-header-languages" id={menuId}>
              {Object.entries({ uz: 'O‘zbekcha', ru: 'Русский', en: 'English' }).map(([value, label]) => <button type="button" key={value} aria-pressed={value === lang} onClick={() => { onSelectLang(value); setOpen(false); trigger.current?.focus(); }}>{label}</button>)}
            </div>}
          </div>
          <PublicHeaderAction back={login} href={!login && !onNavigate ? 'https://epchilrobot.uz/' : undefined} onClick={onNavigate}>{t(login ? 'login_back' : 'nav_login')}</PublicHeaderAction>
        </div>
      </div>
    </header>
  );
}
