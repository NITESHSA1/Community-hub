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
    <main className="neo-page flex min-h-screen items-center py-6 sm:py-8">
      <div className="neo-container grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)] lg:items-center lg:gap-12">
        <div className="space-y-4">
          <p className="inline-block border-[0.125rem] border-black bg-[#B08CFF] px-2.5 py-1 text-xs font-black text-black shadow-[0.1875rem_0.1875rem_0_#000]">
            CommunityHub
          </p>
          <h1 className="neo-display max-w-[18ch] text-[clamp(2.25rem,2.8vw+0.75rem,3.5rem)] leading-[1.06] text-black">
            Run your{' '}
            <mark className="neo-highlight bg-[#FFE500] text-black">building</mark>{' '}
            without guesswork.
          </h1>
          <p className="max-w-[46ch] text-base font-medium text-black">
            Sign in with your resident, guard, or admin account to handle complaints, visitor
            approvals, and community notices.
          </p>
          <div className="hidden flex-wrap gap-2 pt-1 sm:flex" aria-hidden="true">
            <span className="neo-tag bg-[#22D3C5]">Complaints</span>
            <span className="neo-tag bg-[#FFE500]">Live visitors</span>
            <span className="neo-tag bg-[#FF6B6B]">Notices</span>
          </div>
        </div>

        <NeoWindow title="Sign in" accent="turquoise" heading className="w-full max-w-[28rem] lg:justify-self-end">
          <div className="p-5 sm:p-6">
            <p className="text-sm font-medium text-black/80">
              Use your community email and password.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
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
                  className="border-[0.15625rem] border-black bg-[#FF6B6B] px-3 py-2 text-sm font-bold text-black shadow-[0.1875rem_0.1875rem_0_#000]"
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
