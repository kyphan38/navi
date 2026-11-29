// Generated from _shared/modules/auth/LoginView.tsx. Edit there, then run: ws kit sync
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/contexts/AuthContext';
import { hasAllowlist } from '@/lib/auth/allowed-user';
import { missingConfig } from '@/lib/firebase-client';

/**
 * The sign-in screen of the static journal apps: icon, name, one line, one outlined
 * "Continue with Google" button. Uses the app's own AuthContext.
 */
export function LoginScreen({ name, tagline, mainClassName }: { name: string; tagline: string; mainClassName: string }) {
  const router = useRouter();
  const { user, loading, signingIn, error, signIn } = useAuth();
  const missing = missingConfig();

  useEffect(() => {
    if (!loading && user) router.replace('/');
  }, [loading, user, router]);

  return (
    <main className={`${mainClassName} flex min-h-dvh flex-col items-center justify-center gap-8 pb-[12dvh] text-center`}>
      <div className="flex flex-col items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, no image optimization needed */}
        <img src={`/branding/${name}-icon.svg`} alt="" width={40} height={40} />
        <div>
          <h1 className="text-xl font-medium tracking-tight">{name}</h1>
          <p className="mt-1 text-sm text-faint">{tagline}</p>
        </div>
      </div>

      {missing.length > 0 || !hasAllowlist() ? (
        <p className="max-w-xs text-sm text-muted">
          Firebase is not configured yet. Fill <code className="font-mono text-xs">.env.local</code> using{' '}
          <code className="font-mono text-xs">.env.example</code>.
        </p>
      ) : (
        <button
          type="button"
          onClick={signIn}
          disabled={loading || signingIn}
          className="w-full max-w-xs rounded-full border border-line px-4 py-3 text-sm text-ink transition-colors hover:bg-wash disabled:opacity-40"
        >
          {signingIn ? 'Signing in…' : 'Continue with Google'}
        </button>
      )}

      {error && (
        <p role="alert" className="max-w-xs text-sm text-muted">
          {error}
        </p>
      )}
    </main>
  );
}
