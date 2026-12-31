'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { CaptchaWidget, isCaptchaEnabled } from '@/components/CaptchaWidget';
import { apiLogin, apiResendVerification, ApiRequestError, ACCOUNT_BLOCKED_CODE, EMAIL_NOT_VERIFIED_CODE } from '@/lib/api';
import { safeNextPath } from '@/lib/auth-redirect';
import { CONTACTS, telegramHref } from '@/lib/site-config';

function LoginForm() {
  const { user, isLoading, login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get('next') ?? searchParams.get('redirect'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const captchaOn = isCaptchaEnabled();

  useEffect(() => {
    const msg = sessionStorage.getItem('inrium_flash_message');
    if (msg) {
      setFlash(msg);
      sessionStorage.removeItem('inrium_flash_message');
    }
  }, []);

  useEffect(() => {
    if (!isLoading && user) router.replace(nextPath);
  }, [user, isLoading, router, nextPath]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setResendMessage('');
    setNeedsVerification(false);
    setBlocked(false);
    if (captchaOn && !captchaToken) {
      setError('Підтвердіть, що ви не робот.');
      return;
    }
    setSubmitting(true);
    try {
      const authUser = await apiLogin(email.trim(), password, captchaToken ?? undefined);
      login(authUser);
      router.push(nextPath);
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.code === EMAIL_NOT_VERIFIED_CODE) {
        setNeedsVerification(true);
      }
      setBlocked(err instanceof ApiRequestError && err.code === ACCOUNT_BLOCKED_CODE);
      setError(err instanceof Error ? err.message : 'Помилка входу');
      setCaptchaReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setResendMessage('');
    try {
      const res = await apiResendVerification(email.trim(), captchaToken ?? undefined);
      setResendMessage(res.message);
    } catch (err: unknown) {
      setResendMessage(err instanceof Error ? err.message : 'Не вдалося надіслати лист');
    } finally {
      setCaptchaReset((n) => n + 1);
    }
  }

  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
        Завантаження…
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--bg)',
        padding: '24px',
      }}
    >
      <Link href="/" style={{ textDecoration: 'none', marginBottom: 32 }}>
        <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: '0.12em', color: 'var(--accent-text)', textTransform: 'uppercase' }}>
          INRIUM
        </span>
      </Link>

      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          padding: '36px 32px',
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
          Вхід до акаунту
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 28 }}>
          Ще немає акаунту?{' '}
          <Link href="/register" style={{ color: 'var(--accent-text)', textDecoration: 'none' }}>Реєстрація</Link>
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field label="Електронна пошта">
            <Input
              type="email"
              value={email}
              onChange={setEmail}
              placeholder="name@example.com"
              hasError={!!error}
              required
            />
          </Field>

          <Field label="Пароль">
            <Input
              type="password"
              value={password}
              onChange={setPassword}
              placeholder="••••••••"
              hasError={!!error}
              required
            />
          </Field>

          <div style={{ textAlign: 'right', marginTop: -8 }}>
            <Link href="/forgot-password" style={{ fontSize: 13, color: 'var(--accent-text)', textDecoration: 'none' }}>
              Забули пароль?
            </Link>
          </div>

          {flash && (
            <div style={{ padding: '10px 14px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 8, fontSize: 13, color: 'var(--success)' }}>
              {flash}
            </div>
          )}

          <CaptchaWidget onToken={setCaptchaToken} resetKey={captchaReset} />

          {error && <ErrorBox>{error}</ErrorBox>}

          {blocked && (CONTACTS.email || CONTACTS.telegram) && (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              Вважаєте, що це помилка? Напишіть нам:{' '}
              <a
                href={CONTACTS.email ? `mailto:${CONTACTS.email}` : telegramHref(CONTACTS.telegram ?? '')}
                style={{ color: 'var(--accent-text)' }}
              >
                {CONTACTS.email ?? CONTACTS.telegram}
              </a>
            </p>
          )}

          {needsVerification && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={!email.trim() || (captchaOn && !captchaToken)}
                style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent-text)', cursor: 'pointer', fontSize: 13 }}
              >
                Надіслати лист підтвердження ще раз
              </button>
              {resendMessage && <p style={{ marginTop: 8, color: 'var(--success)' }}>{resendMessage}</p>}
            </div>
          )}

          <SubmitButton loading={submitting}>
            {submitting ? 'Вхід...' : 'Увійти'}
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
          Завантаження…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

// ─── Shared form primitives (local, auth pages only) ─────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-dim)', marginBottom: 6 }}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Input({
  type, value, onChange, placeholder, hasError, required,
}: {
  type: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hasError?: boolean;
  required?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      style={{
        width: '100%',
        padding: '10px 14px',
        background: 'var(--input-bg)',
        border: `1px solid ${hasError ? '#ef4444' : 'var(--border)'}`,
        borderRadius: 8,
        color: 'var(--text)',
        fontSize: 14,
        outline: 'none',
        boxSizing: 'border-box',
      }}
      onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--accent)'; }}
      onBlur={(e) => { e.currentTarget.style.borderColor = hasError ? '#ef4444' : 'var(--border)'; }}
    />
  );
}

function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      padding: '10px 14px',
      background: 'rgba(239,68,68,0.1)',
      border: '1px solid rgba(239,68,68,0.3)',
      borderRadius: 8,
      fontSize: 13,
      color: 'var(--danger)',
    }}>
      {children}
    </div>
  );
}

function SubmitButton({ loading, children }: { loading: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading}
      style={{
        marginTop: 4,
        padding: '11px',
        background: loading ? 'var(--border)' : 'var(--accent-solid)',
        color: loading ? 'var(--text-muted)' : 'var(--accent-on)',
        border: 'none',
        borderRadius: 8,
        fontSize: 15,
        fontWeight: 600,
        cursor: loading ? 'not-allowed' : 'pointer',
        transition: 'background-color 0.15s',
      }}
    >
      {children}
    </button>
  );
}
