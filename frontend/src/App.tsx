import { useEffect, useState } from 'react';
import { ApiError, fetchMe } from './api';
import { AdminView } from './components/AdminView';
import { GuardView } from './components/GuardView';
import { LoginView } from './components/LoginView';
import { NeoWindow } from './components/NeoWindow';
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
      <main className="neo-page flex min-h-screen items-center justify-center px-4">
        <p className="border-[3px] border-black bg-[#FFE500] px-5 py-3 text-sm font-black text-black shadow-[4px_4px_0_#000]">
          Verifying session...
        </p>
      </main>
    );
  }

  if (verifyError) {
    return (
      <main className="neo-page flex min-h-screen items-center justify-center px-4">
        <NeoWindow title="session-error" accent="coral" className="w-full max-w-md">
          <div className="p-6">
            <h1 className="text-2xl font-black text-black">Session check failed</h1>
            <p
              role="alert"
              className="mt-3 border-2 border-black bg-[#FF6B6B] px-3 py-2 text-sm font-bold text-black"
            >
              {verifyError}
            </p>
            <button
              type="button"
              onClick={handleLogout}
              className="neo-btn mt-4 w-full bg-[#FFE500] px-4 text-sm"
            >
              Sign out
            </button>
          </div>
        </NeoWindow>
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
    <main className="neo-page flex min-h-screen items-center justify-center px-4">
      <NeoWindow title="access-limited" accent="purple" className="w-full max-w-md">
        <div className="p-6">
          <h1 className="text-2xl font-black text-black">Access limited</h1>
          <p className="mt-2 text-sm font-medium text-black">
            This portal is currently available to <span className="font-black">RESIDENT</span>,{' '}
            <span className="font-black">GUARD</span>, and <span className="font-black">ADMIN</span>{' '}
            accounts. Signed in as{' '}
            <span className="neo-tag bg-[#FFE500]">{session.user.role}</span>.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="neo-btn mt-5 w-full bg-[#FFE500] px-4 text-sm"
          >
            Sign out
          </button>
        </div>
      </NeoWindow>
    </main>
  );
}
