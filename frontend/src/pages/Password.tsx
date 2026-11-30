import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useViewer } from '../lib/auth';
import { supabase } from '../lib/supabase';

const MIN = 12;

// Accounts are created in the Supabase dashboard with a first password someone else chose.
// This is where the person it belongs to replaces it with one only they know.
export default function Password() {
  const viewer = useViewer();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setDone(false);
    if (password !== again) return setError('The two passwords do not match.');
    setPending(true);
    setError('');
    const { error } = await supabase.auth.updateUser({ password });
    setPending(false);
    if (error) return setError(error.message);
    setPassword('');
    setAgain('');
    setDone(true);
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-8 sm:px-6">
      <Link to="/pipeline" className="text-sm text-ink-muted hover:text-brass-deep">← Pipeline</Link>
      <h1 className="mt-4 text-3xl">Password</h1>
      <p className="mt-2 text-sm text-ink-muted">Signed in as {viewer.email}.</p>

      <form onSubmit={submit} className="mt-6 space-y-4">
        {/* Lets a password manager file the new password under the right account. */}
        <input type="email" autoComplete="username" value={viewer.email} readOnly hidden />
        <div>
          <label className="label" htmlFor="new-password">New password</label>
          <input
            id="new-password"
            className="field"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <p className="mt-1 text-xs text-ink-muted">At least {MIN} characters.</p>
        </div>
        <div>
          <label className="label" htmlFor="new-password-again">Type it again</label>
          <input
            id="new-password-again"
            className="field"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN}
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-brass-deep" role="alert">{error}</p>}
        {done && <p className="text-sm" role="status">Password changed. Use it the next time you sign in.</p>}
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </main>
  );
}
