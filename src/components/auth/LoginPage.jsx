import React, { useEffect, useState } from 'react';
import { getLandingText } from '../../constants/landingTranslations';
import './LoginPage.css';
import PublicHeader from '../common/PublicHeader';

export default function LoginPage({
  lang: propLang,
  onSelectLang: propOnSelectLang,
  handleLoginSubmit,
  loginPassword,
  loginEmail, setLoginEmail, loginMode, setLoginMode,
  setLoginPassword,
  loginError,
  setLoginError,
  loginLoading,
  showPassword,
  setShowPassword,
  onBackToLanding,
}) {
  const [localLang, setLocalLang] = useState(() => {
    try {
      const saved = localStorage.getItem('rsa_landing_lang');
      if (saved === 'ru' || saved === 'en' || saved === 'uz') return saved;
    } catch {}
    return 'en';
  });

  const activeLang = propLang || localLang;
  const t = (key) => getLandingText(key, activeLang);

  const handleSelectLang = (selectedLang) => {
    if (propOnSelectLang) {
      propOnSelectLang(selectedLang);
    } else {
      setLocalLang(selectedLang);
      try {
        localStorage.setItem('rsa_landing_lang', selectedLang);
        document.documentElement.lang = selectedLang;
      } catch {}
    }
  };

  useEffect(() => {
    document.documentElement.classList.add('login-page-active');
    try {
      document.documentElement.lang = activeLang;
    } catch {}
    return () => {
      document.documentElement.classList.remove('login-page-active');
    };
  }, [activeLang]);



  const copy = {
    uz: { student: 'O‘quvchi', staff: 'Admin / Teacher', studentHelp: 'Guruhga kirish uchun parolni kiriting.', staffHelp: 'Email va parolingiz bilan kiring.', email: 'Email', footer: 'Barcha huquqlar himoyalangan.' },
    ru: { student: 'Ученик', staff: 'Админ / Учитель', studentHelp: 'Введите пароль для входа в группу.', staffHelp: 'Введите email и пароль.', email: 'Email', footer: 'Все права защищены.' },
    en: { student: 'Student', staff: 'Admin / Teacher', studentHelp: 'Enter your password to open your group.', staffHelp: 'Sign in with your email and password.', email: 'Email', footer: 'All rights reserved.' },
  }[activeLang];
  const changeMode = (mode) => {
    setLoginMode(mode);
    setLoginError('');
    setShowPassword(false);
  };
  return (
    <div className="ep-login">
      <PublicHeader lang={activeLang} onSelectLang={handleSelectLang} login onNavigate={onBackToLanding} />
      <main className="ep-login-main">
        <div className="ep-login-content">
          <h1>{t('login_title')}</h1>
          <p className="ep-login-description">{loginMode === 'staff' ? copy.staffHelp : copy.studentHelp}</p>
          <form onSubmit={handleLoginSubmit} aria-busy={loginLoading}>
            <div className="ep-login-modes" role="group" aria-label={t('login_title')}>
              <button type="button" disabled={loginLoading} aria-pressed={loginMode === 'student'} onClick={() => changeMode('student')}>{copy.student}</button>
              <button type="button" disabled={loginLoading} aria-pressed={loginMode === 'staff'} onClick={() => changeMode('staff')}>{copy.staff}</button>
            </div>
            {loginMode === 'staff' && <div className="ep-login-field">
              <label htmlFor="loginEmail">{copy.email}</label>
              <input id="loginEmail" name="email" type="email" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={loginLoading} placeholder="name@example.com" />
            </div>}
            <div className="ep-login-field">
              <label htmlFor="loginPassword">{t('login_pass_label')}</label>
              <div className="ep-login-password">
                <input id="loginPassword" name="password" type={showPassword ? 'text' : 'password'} value={loginPassword} onChange={e => setLoginPassword(e.target.value)} autoComplete="current-password" placeholder={t('login_pass_ph')} required disabled={loginLoading} aria-invalid={!!loginError} aria-describedby={loginError ? 'login-error' : undefined} />
                <button type="button" disabled={loginLoading} onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? t('login_pass_hide') : t('login_pass_show')} aria-pressed={showPassword}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" />{showPassword && <path d="m3 3 18 18" />}</svg>
                </button>
              </div>
            </div>
            {loginError && <p id="login-error" className="ep-login-error" role="alert">{loginError}</p>}
            <button type="submit" className="ep-login-submit" disabled={loginLoading}>{loginLoading ? t('login_btn_loading') : t('login_btn_submit')}</button>
          </form>
        </div>
      </main>
      <footer className="ep-login-footer">{new Date().getFullYear()} · EPCHIL COM · {copy.footer}</footer>
    </div>
  );
}
