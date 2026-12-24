import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Database, KeyRound, Mail } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { isSafeOAuthUrl } from '../shared/validation';
import type { Locale, UserProfile } from '../shared/types';

interface AuthPageProps {
  locale: Locale;
  onLocaleChange: (loc: Locale) => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'otp';

export const AuthPage: React.FC<AuthPageProps> = ({
  locale,
  onLocaleChange,
  onAuthenticated,
}) => {
  const [supabaseEnabled, setSupabaseEnabled] = useState<boolean | null>(null);
  const [oauthProviders, setOauthProviders] = useState<{
    email: boolean;
    google: boolean;
    facebook: boolean;
  }>({ email: true, google: true, facebook: true });
  const [configError, setConfigError] = useState<string | null>(null);
  const [mode, setMode] = useState<AuthMode>('login');
  const [otpPurpose, setOtpPurpose] = useState<'register' | 'forgot' | 'unlock'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);
  const [emailSentNotice, setEmailSentNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const popupRef = useRef<Window | null>(null);

  const isEn = locale === 'en';

  useEffect(() => {
    let active = true;
    api
      .authConfig()
      .then((cfg) => {
        if (!active) return;
        setSupabaseEnabled(cfg.supabaseEnabled);
        if (cfg.providers) {
          setOauthProviders(cfg.providers);
        }
        setConfigError(cfg.configError || null);
        if (cfg.configError) {
          setError(cfg.configError);
        }
      })
      .catch(() => {
        // ignore config fetch error
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const payload = event.data as
        | { type?: string; accessToken?: string; code?: string; error?: string }
        | undefined;
      if (!payload || payload.type !== 'splitfun-oauth') return;
      popupRef.current = null;

      if (payload.error) {
        setLoading(false);
        const lowerErr = payload.error.toLowerCase();
        if (lowerErr.includes('unable to exchange external code')) {
          setError(
            isEn
              ? 'Supabase could not exchange the Google authorization code. Please verify that the Google Client Secret in Supabase Dashboard → Authentication → Providers → Google matches your Google Cloud Web OAuth Client (no extra spaces) and click Save.'
              : 'Supabase không thể đổi mã xác thực từ Google (Client Secret không khớp hoặc Client không phải loại Web application). Vui lòng kiểm tra lại Client ID & Client Secret trong Supabase Dashboard → Authentication → Providers → Google (không dư khoảng trắng) rồi bấm Save.'
          );
        } else {
          setError(payload.error);
        }
        return;
      }

      if (payload.accessToken || payload.code) {
        setLoading(true);
        setError(null);
        try {
          const res = await api.exchangeOAuth({
            accessToken: payload.accessToken || undefined,
            code: payload.code || undefined,
          });
          onAuthenticated(res.token, res.user);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Đăng nhập OAuth thất bại');
        } finally {
          setLoading(false);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onAuthenticated, isEn]);

  const handleOAuth = async (provider: 'google' | 'facebook') => {
    setError(null);
    setLoading(true);
    try {
      let enabled = supabaseEnabled;
      let providers = oauthProviders;
      let currentConfigError = configError;

      if (enabled === null) {
        const cfg = await api.authConfig();
        enabled = cfg.supabaseEnabled;
        setSupabaseEnabled(cfg.supabaseEnabled);
        if (cfg.providers) {
          providers = cfg.providers;
          setOauthProviders(cfg.providers);
        }
        currentConfigError = cfg.configError || null;
        setConfigError(currentConfigError);
      }

      if (enabled && currentConfigError) {
        setError(currentConfigError);
        setLoading(false);
        return;
      }
      if (enabled && !providers[provider]) {
        const label = provider === 'google' ? 'Google' : 'Facebook';
        setError(
          isEn
            ? `${label} sign-in is not enabled in your Supabase project yet. Enable ${label} under Supabase Dashboard → Authentication → Providers, or sign in with Email & Password below.`
            : `Đăng nhập ${label} chưa được bật trên dự án Supabase. Hãy bật ${label} trong Supabase Dashboard → Authentication → Providers, hoặc đăng nhập bằng Email & Mật khẩu bên dưới.`
        );
        setLoading(false);
        return;
      }

      if (enabled) {
        const { url } = await api.getOAuthUrl(provider);
        if (!isSafeOAuthUrl(url)) {
          throw new Error(
            isEn ? 'Invalid OAuth redirect URL returned by server.' : 'URL đăng nhập OAuth không hợp lệ.'
          );
        }
        const popup = window.open(url, 'splitfun_oauth_popup', 'width=540,height=680');
        if (!popup) {
          setLoading(false);
          setError(
            isEn
              ? 'Popup was blocked by your browser. Please allow popups for this site and try again.'
              : 'Trình duyệt đang chặn cửa sổ bật lên. Vui lòng cho phép popup rồi thử lại.'
          );
          return;
        }
        popupRef.current = popup;
        const timer = window.setInterval(() => {
          if (popup.closed) {
            window.clearInterval(timer);
            if (popupRef.current === popup) popupRef.current = null;
            setLoading(false);
          }
        }, 500);
        return;
      }

      const demoEmail =
        provider === 'google' ? 'phuong@splitfun.vn' : 'lu@splitfun.vn';
      const res = await api.oauthLogin(provider, demoEmail);
      onAuthenticated(res.token, res.user);
      setLoading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi đăng nhập');
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailSentNotice(false);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login(email, password);
        onAuthenticated(res.token, res.user);
      } else if (mode === 'register') {
        const res = await api.register(email, password, displayName);
        if (res.token && res.user) {
          onAuthenticated(res.token, res.user);
          return;
        }
        setOtpPurpose('register');
        setDemoOtpHint(res.demoOtp ?? null);
        setEmailSentNotice(Boolean(res.emailSent));
        setMode('otp');
      } else if (mode === 'forgot') {
        const res = await api.requestOtp(email, 'forgot');
        setOtpPurpose('forgot');
        setDemoOtpHint(res.demoOtp ?? null);
        setEmailSentNotice(Boolean(res.emailSent));
        setMode('otp');
      } else if (mode === 'otp') {
        const res = await api.verifyOtp(
          email,
          otpCode,
          otpPurpose === 'forgot' ? newPassword : undefined
        );
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_LOCKED') {
        setError(err.message);
        try {
          const otpRes = await api.requestOtp(email, 'unlock');
          setOtpPurpose('unlock');
          setDemoOtpHint(otpRes.demoOtp ?? null);
          setEmailSentNotice(Boolean(otpRes.emailSent));
          setMode('otp');
        } catch {
          // ignore
        }
      } else {
        setError(err instanceof Error ? err.message : 'Đã có lỗi xảy ra');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--sf-bg)] px-4 py-8 sm:py-12 flex flex-col justify-center">
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left intro + Quick Demo / Cloud Info */}
        <div className="lg:col-span-6 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <span className="font-display text-2xl font-bold tracking-tight">
              <span className="text-[var(--sf-primary)]">Split</span>
              <span className="text-[var(--sf-fun)]">Fun</span>
            </span>
            <div
              role="group"
              aria-label={isEn ? 'Language' : 'Ngôn ngữ'}
              className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1"
            >
              {(['vi', 'en'] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  aria-pressed={locale === loc}
                  onClick={() => onLocaleChange(loc)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    locale === loc
                      ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                      : 'text-[var(--sf-muted)] hover:text-[var(--sf-ink)]'
                  }`}
                >
                  {loc === 'vi' ? 'Tiếng Việt' : 'English'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-bold text-[var(--sf-ink)] leading-tight text-balance">
              {isEn
                ? 'Transparent group expenses, advances, and settlement.'
                : 'Ghi chi phí nhóm, quản lý quỹ và quyết toán minh bạch.'}
            </h1>
            <p className="text-base text-[var(--sf-muted)] max-w-xl leading-relaxed">
              {isEn
                ? 'Independent trips and events. Automatic equal splits, separate advance tracking, and instant settlement balances.'
                : 'Mỗi chuyến đi là một dự án độc lập. Chia đều khoản chi tự động, theo dõi quỹ tạm ứng tách biệt và tính số tiền cần chuyển chuẩn xác.'}
            </p>
          </div>

          <section
            aria-label={isEn ? 'Cloud persistence' : 'Lưu trữ đồng bộ Supabase'}
            className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--sf-ink)]">
                {isEn
                  ? 'Synced with Supabase Auth & PostgreSQL'
                  : 'Đồng bộ xác thực & dữ liệu trên Supabase'}
              </h2>
              <Database className="w-4 h-4 text-[var(--sf-primary)]" />
            </div>
            <p className="text-xs text-[var(--sf-muted)] leading-relaxed">
              {isEn
                ? 'Sign in or create an account to persist your trips, fund records, receipts, and settlement balances across devices.'
                : 'Đăng nhập hoặc tạo tài khoản mới để lưu toàn bộ chuyến đi, quỹ tạm ứng, hóa đơn và lịch sử quyết toán trên cơ sở dữ liệu đám mây.'}
            </p>
          </section>
        </div>

        {/* Right standard auth card */}
        <div className="lg:col-span-6">
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-6 space-y-4"
            noValidate
          >
            <h2 className="text-xl font-bold text-[var(--sf-ink)]">
              {mode === 'login'
                ? isEn
                  ? 'Sign in'
                  : 'Đăng nhập'
                : mode === 'register'
                ? isEn
                  ? 'Create account'
                  : 'Tạo tài khoản'
                : mode === 'forgot'
                ? isEn
                  ? 'Reset password'
                  : 'Quên mật khẩu'
                : isEn
                ? 'Enter 6-digit OTP'
                : 'Xác minh mã OTP'}
            </h2>

            {(mode === 'login' || mode === 'register') && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleOAuth('google')}
                    className={`min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] transition-colors whitespace-nowrap shrink-0 ${
                      supabaseEnabled === true && !oauthProviders.google ? 'opacity-70' : ''
                    }`}
                  >
                    {isEn ? 'Continue with Google' : 'Tiếp tục với Google'}
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleOAuth('facebook')}
                    className={`min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] transition-colors whitespace-nowrap shrink-0 ${
                      supabaseEnabled === true && !oauthProviders.facebook ? 'opacity-70' : ''
                    }`}
                  >
                    {isEn ? 'Continue with Facebook' : 'Tiếp tục với Facebook'}
                  </button>
                </div>
                {supabaseEnabled === true && !configError && (!oauthProviders.google || !oauthProviders.facebook) && (
                  <p className="text-xs text-[var(--sf-muted)]">
                    {isEn
                      ? 'Note: Enable Google/Facebook in Supabase Authentication → Providers to activate social login.'
                      : 'Lưu ý: Cần bật Google/Facebook trong Supabase Authentication → Providers để dùng đăng nhập nhanh.'}
                  </p>
                )}
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[var(--sf-border)]" />
                  <span className="px-3 text-xs text-[var(--sf-muted)]">
                    {isEn ? 'or with email' : 'hoặc dùng email'}
                  </span>
                  <div className="flex-grow border-t border-[var(--sf-border)]" />
                </div>
              </>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 dark:border-red-800 bg-[var(--sf-neg-soft)] p-3 text-sm text-[var(--sf-neg)] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'otp' && (demoOtpHint || emailSentNotice) && (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-[var(--sf-pos-soft)] p-3 text-sm text-[var(--sf-pos)] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {demoOtpHint ? (
                    <>
                      {isEn ? 'Demo OTP sent to email: ' : 'Mã OTP minh họa đã gửi qua email: '}
                      <strong className="num">{demoOtpHint}</strong>
                    </>
                  ) : isEn ? (
                    'Verification code sent to your email. Check your inbox and enter the 6-digit code below.'
                  ) : (
                    'Mã xác thực đã được gửi tới email của bạn. Vui lòng kiểm tra hộp thư và nhập mã 6 chữ số bên dưới.'
                  )}
                </span>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
                >
                  {isEn ? 'Display name' : 'Tên hiển thị'}
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={isEn ? 'e.g. Minh Anh' : 'Ví dụ: Minh Anh'}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
                />
              </div>
            )}

            {mode !== 'otp' && (
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[var(--sf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ban@email.com"
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'register') && (
              <div>
                <label
                  htmlFor="auth-pw"
                  className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
                >
                  {isEn ? 'Password' : 'Mật khẩu'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[var(--sf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-pw"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
                  />
                </div>
                {mode === 'register' && (
                  <p className="text-xs text-[var(--sf-muted)] mt-1.5">
                    {isEn
                      ? 'Minimum 8 characters with uppercase, lowercase, and a number. One login method per account.'
                      : 'Tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số. Mỗi tài khoản chỉ gắn một phương thức đăng nhập.'}
                  </p>
                )}
              </div>
            )}

            {mode === 'otp' && (
              <>
                <div>
                  <label
                    htmlFor="auth-otp"
                    className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
                  >
                    {isEn ? '6-digit OTP code' : 'Mã OTP (6 chữ số)'}
                  </label>
                  <input
                    id="auth-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] num tracking-widest"
                  />
                </div>
                {otpPurpose === 'forgot' && (
                  <div>
                    <label
                      htmlFor="auth-newpw"
                      className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
                    >
                      {isEn ? 'New password' : 'Mật khẩu mới'}
                    </label>
                    <input
                      id="auth-newpw"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
                    />
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 disabled:opacity-50 transition-all"
            >
              {mode === 'login'
                ? isEn
                  ? 'Sign in'
                  : 'Đăng nhập'
                : mode === 'register'
                ? isEn
                  ? 'Register & Send OTP'
                  : 'Đăng ký & Gửi OTP'
                : mode === 'forgot'
                ? isEn
                  ? 'Send OTP'
                  : 'Gửi mã OTP'
                : isEn
                ? 'Verify OTP'
                : 'Xác minh'}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-sm border-t border-[var(--sf-border)]">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode(mode === 'login' ? 'register' : 'login');
                }}
                className="text-[var(--sf-primary)] font-semibold hover:underline min-h-[36px]"
              >
                {mode === 'login'
                  ? isEn
                    ? 'Create an account'
                    : 'Chưa có tài khoản? Đăng ký'
                  : isEn
                  ? 'Back to sign in'
                  : 'Quay lại đăng nhập'}
              </button>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('forgot');
                  }}
                  className="text-[var(--sf-muted)] hover:text-[var(--sf-ink)] min-h-[36px]"
                >
                  {isEn ? 'Forgot password?' : 'Quên mật khẩu?'}
                </button>
              )}
            </div>

            {mode === 'login' && (
              <p className="text-xs text-[var(--sf-muted)]">
                {isEn
                  ? 'Account locks after 10 consecutive failed attempts and unlocks via email OTP.'
                  : 'Bảo mật: Khóa tạm thời sau 10 lần nhập sai liên tiếp, mở khóa bằng OTP qua email.'}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
