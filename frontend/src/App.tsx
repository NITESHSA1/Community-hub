import { useEffect, useState } from 'react';
import { ApiError, fetchMe } from './api';
import { AdminView } from './components/AdminView';
import { GuardView } from './components/GuardView';
import { LoginView } from './components/LoginView';
import { ResidentView } from './components/ResidentView';
import type { LoginResponse } from './types';

const STORAGE_KEY = 'communityhub_session';

function loadSession(): LoginResponse | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LoginResponse) : null;
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export default function App() {
  const [session, setSession] = useState<LoginResponse | null>(() => loadSession());
  const [verifying, setVerifying] = useState<boolean>(() => loadSession() !== null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    const stored = loadSession();
    if (!stored) {
      setVerifying(false);
      return;
    }

    const controller = new AbortController();
    setVerifying(true);
    setVerifyError(null);

    fetchMe(stored.accessToken, controller.signal)
      .then((freshUser) => {
        if (controller.signal.aborted) return;
        const updated: LoginResponse = { ...stored, user: freshUser };
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        setSession(updated);
        setVerifying(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          sessionStorage.removeItem(STORAGE_KEY);
          setSession(null);
          setVerifying(false);
          return;
        }
        setVerifyError(
          err instanceof ApiError ? err.message : 'Unable to verify your session right now.'
        );
        setVerifying(false);
      });

    return () => {
      controller.abort();
    };
  }, []);

  function handleLoggedIn(next: LoginResponse) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setVerifyError(null);
    setVerifying(false);
    setSession(next);
  }

  function handleLogout() {
    sessionStorage.removeItem(STORAGE_KEY);
    setVerifyError(null);
    setVerifying(false);
    setSession(null);
  }

  if (!session) {
    return <LoginView onLoggedIn={handleLoggedIn} />;
  }

  if (verifying) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <p className="text-sm text-slate-600">Verifying session...</p>
      </main>
    );
  }

  if (verifyError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Session check failed</h1>
          <p role="alert" className="mt-2 text-sm text-red-700">
            {verifyError}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-4 min-h-[44px] w-full rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Sign out
          </button>
        </div>
      </main>
    );
  }

  if (session.user.role === 'RESIDENT') {
    return <ResidentView token={session.accessToken} user={session.user} onLogout={handleLogout} />;
  }

  if (session.user.role === 'ADMIN') {
    return <AdminView token={session.accessToken} user={session.user} onLogout={handleLogout} />;
  }

  if (session.user.role === 'GUARD') {
    return <GuardView token={session.accessToken} user={session.user} onLogout={handleLogout} />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Access limited</h1>
        <p className="mt-2 text-sm text-slate-600">
          This portal is currently available to <span className="font-mono">RESIDENT</span>,{' '}
          <span className="font-mono">GUARD</span>, and <span className="font-mono">ADMIN</span>{' '}
          accounts. Signed in as <span className="font-mono">{session.user.role}</span>.
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-4 min-h-[44px] w-full rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Sign out
        </button>
      </div>
    </main>
  );
}
