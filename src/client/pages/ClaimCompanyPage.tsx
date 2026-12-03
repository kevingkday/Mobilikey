import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Copy, KeyRound, Building2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { BrandLogo } from '../components/ui/BrandLogo';

interface ClaimVerifyResponse {
  ok: boolean;
  isNewUser: boolean;
  assignedPassword: string | null;
  user: {
    id: string;
    email: string;
    name: string;
    csrfToken: string;
  };
  company: {
    id: string;
    slug: string;
    name: string;
  };
}

export function ClaimCompanyPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const { refreshUser } = useAuth();

  const startedRef = useRef(false);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<ClaimVerifyResponse | null>(null);

  const [copied, setCopied] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState('');
  const [pwError, setPwError] = useState('');

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    if (!token) {
      setStatus('error');
      setErrorMsg('Missing activation token. Please use the full link from your email.');
      return;
    }

    (async () => {
      try {
        const res = await apiFetch<ClaimVerifyResponse>('/api/companies/claim-verify', {
          method: 'POST',
          body: JSON.stringify({ token }),
        });
        setResult(res);
        setStatus('success');
        await refreshUser();
      } catch (err: any) {
        setStatus('error');
        setErrorMsg(
          err?.message ||
            'This activation link is invalid, has already been used, or has expired.'
        );
      }
    })();
  }, [token, refreshUser]);

  async function handleCopyPassword() {
    if (!result?.assignedPassword) return;
    try {
      await navigator.clipboard.writeText(result.assignedPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API fallback not required; user can select text directly
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!result?.assignedPassword) return;
    setPwError('');
    setPwMessage('');

    if (newPassword.length < 8) {
      setPwError('Password must be at least 8 characters with at least one letter and one number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match.');
      return;
    }

    setPwSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: result.assignedPassword,
          newPassword,
        }),
      });
      setPwMessage('Your password has been updated.');
      setShowChangePassword(false);
      setNewPassword('');
      setConfirmPassword('');
      setResult((prev) => (prev ? { ...prev, assignedPassword: null } : prev));
    } catch (err: any) {
      setPwError(err?.message || 'Could not update password.');
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F9FB] flex flex-col">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-4 text-xs font-medium text-[#526579]">
            <Link to="/announcements" className="hover:text-[#1F2937]">
              Announcements
            </Link>
            <Link to="/search" className="hover:text-[#1F2937]">
              Directory
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-5">
          {status === 'loading' && (
            <div className="py-8 text-center space-y-2">
              <div className="text-sm font-semibold text-[#1F2937]">
                Activating your account &amp; claiming company page...
              </div>
              <p className="text-xs text-[#64748B]">Please wait a moment.</p>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Activation link could not be verified</div>
                  <p className="mt-1">{errorMsg}</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <Link
                  to="/announcements"
                  className="text-xs font-medium text-[#287D7D] hover:underline"
                >
                  Browse announcements
                </Link>
                <Link
                  to="/login"
                  className="rounded bg-[#243B53] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1B2D40]"
                >
                  Sign in
                </Link>
              </div>
            </div>
          )}

          {status === 'success' && result && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#E6F4F1] text-[#287D7D]">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-base font-bold text-[#1F2937]">
                    You now manage {result.company.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-[#526579]">
                    Signed in as <span className="font-medium text-[#1F2937]">{result.user.email}</span>.
                  </p>
                </div>
              </div>

              {result.isNewUser && result.assignedPassword && (
                <div className="rounded-md border border-[#CBD5E1] bg-[#F7F9FB] p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F2937]">
                    <KeyRound className="h-3.5 w-3.5 text-[#287D7D]" />
                    Your assigned password (shown once)
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 select-all rounded border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs font-semibold text-[#1F2937]">
                      {result.assignedPassword}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-semibold text-[#243B53] hover:bg-[#F1F5F9]"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#526579]">
                    Copy and save this password if you want to sign in with email &amp; password later,
                    or sign in anytime using <strong>Continue with Google</strong> with{' '}
                    <span className="font-medium">{result.user.email}</span>.
                  </p>

                  {!showChangePassword ? (
                    <button
                      type="button"
                      onClick={() => setShowChangePassword(true)}
                      className="text-xs font-medium text-[#287D7D] hover:underline"
                    >
                      Change password now
                    </button>
                  ) : (
                    <form onSubmit={handleChangePassword} className="space-y-2 border-t border-[#E2E8F0] pt-3">
                      <input
                        type="password"
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="New password (min 8 chars, letter + number)"
                        className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirm new password"
                        className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                      />
                      {pwError && <p className="text-xs text-red-600">{pwError}</p>}
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={pwSaving}
                          className="rounded bg-[#243B53] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B2D40] disabled:opacity-50"
                        >
                          {pwSaving ? 'Saving...' : 'Save new password'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowChangePassword(false);
                            setPwError('');
                          }}
                          className="text-xs text-[#64748B] hover:text-[#1F2937]"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {pwMessage && (
                <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {pwMessage}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Link
                  to="/profile"
                  className="text-xs font-medium text-[#526579] hover:text-[#1F2937]"
                >
                  Edit your profile
                </Link>
                <Link
                  to={`/c/${result.company.slug}`}
                  className="rounded bg-[#243B53] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B2D40]"
                >
                  Go to {result.company.name} →
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
