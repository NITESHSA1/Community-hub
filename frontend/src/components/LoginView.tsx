import { FormEvent, useState } from 'react';
import { ApiError, login } from '../api';
import type { LoginResponse } from '../types';
import { NeoWindow } from './NeoWindow';

interface LoginViewProps {
  onLoggedIn: (session: LoginResponse) => void;
}

export function LoginView({ onLoggedIn }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await login(email.trim(), password);
      onLoggedIn(session);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="neo-page flex min-h-screen items-center justify-center px-4 py-8 sm:py-12">
      <div className="grid w-full max-w-4xl gap-8 md:grid-cols-[1.05fr_0.95fr] md:items-center">
        <div className="space-y-4">
          <p className="inline-block border-2 border-black bg-[#B08CFF] px-2.5 py-1 text-xs font-black text-black shadow-[3px_3px_0_#000]">
            CommunityHub
          </p>
          <h1 className="neo-display text-5xl text-black sm:text-6xl">
            Run your{' '}
            <mark className="neo-highlight bg-[#FFE500] text-black">building</mark>{' '}
            without guesswork.
          </h1>
          <p className="max-w-[42ch] text-base font-medium text-black">
            Sign in with your resident, guard, or admin account to handle complaints, visitor
            approvals, and community notices.
          </p>
          <div className="hidden flex-wrap gap-2 pt-2 md:flex" aria-hidden="true">
            <span className="neo-tag bg-[#22D3C5]">Complaints</span>
            <span className="neo-tag bg-[#FFE500]">Live visitors</span>
            <span className="neo-tag bg-[#FF6B6B]">Notices</span>
          </div>
        </div>

        <NeoWindow title="sign-in" accent="turquoise" className="w-full">
          <div className="p-5 sm:p-6">
            <h2 className="text-2xl font-black tracking-tight text-black">Sign in</h2>
            <p className="mt-1 text-sm font-medium text-black/80">
              Use your community email and password.
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              <div>
                <label htmlFor="email" className="block text-sm font-extrabold text-black">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.test"
                  className="neo-input mt-1 w-full px-3 text-base"
                  required
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-extrabold text-black">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="neo-input mt-1 w-full px-3 text-base"
                  required
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="border-[2.5px] border-black bg-[#FF6B6B] px-3 py-2 text-sm font-bold text-black shadow-[3px_3px_0_#000]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="neo-btn w-full bg-[#FFE500] px-4 text-base"
              >
                {submitting ? 'Signing in...' : 'Sign in'}
              </button>
            </form>
          </div>
        </NeoWindow>
      </div>
    </main>
  );
}
