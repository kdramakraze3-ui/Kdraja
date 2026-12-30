import React, { useState } from 'react';
import { X, Lock, Mail, User, ShieldCheck, Database, Sparkles, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api.js';
import { UserAccount } from '../../types/index.js';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (user: UserAccount, message?: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onAuthSuccess
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'google' | 'supabase'>('google');
  const [email, setEmail] = useState('anipunchyt@gmail.com');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [supabaseUrl, setSupabaseUrl] = useState('https://api.nuvio.tv');
  const [anonKey, setAnonKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleLogin = async (customEmail?: string) => {
    setError(null);
    setIsLoading(true);

    try {
      const targetEmail = customEmail || email || 'anipunchyt@gmail.com';
      const displayName = name || (targetEmail.includes('@') ? targetEmail.split('@')[0] : 'Companion User');

      const res = await api.loginWithGoogle({
        email: targetEmail,
        name: displayName,
        avatar: 'pineapple'
      });

      if (res.success) {
        onAuthSuccess(res.user, res.message || `Signed in with Google as ${res.user.email}`);
        onClose();
      }
    } catch (err: any) {
      setError(err.message || 'Google authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (mode === 'google') {
        await handleGoogleLogin();
        return;
      }

      if (mode === 'login') {
        const res = await api.login({ email, password });
        onAuthSuccess(res.user, 'Logged in successfully!');
        onClose();
      } else if (mode === 'register') {
        const res = await api.register({ email, password, name });
        onAuthSuccess(res.user, 'Account registered and logged in!');
        onClose();
      } else if (mode === 'supabase') {
        const res = await api.loginWithSupabase({
          email,
          password,
          supabaseUrl: supabaseUrl.trim() || undefined,
          anonKey: anonKey.trim() || undefined
        });
        if (res.success) {
          const userObj: UserAccount = {
            id: res.user?.id || 'supabase-user',
            email: res.user?.email || email,
            name: res.user?.userMetadata?.name || email.split('@')[0],
            avatar: 'pineapple',
            createdAt: new Date().toISOString(),
            lastLogin: new Date().toISOString(),
            supabaseUrl,
            supabaseAccessToken: res.accessToken
          };
          onAuthSuccess(userObj, res.message || 'Connected to Supabase database!');
          onClose();
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication operation failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-[#131510] border border-white/10 shadow-2xl flex flex-col gap-5 text-left relative"
      >
        <button
          onClick={onClose}
          className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title Lockup */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider font-mono">
            <Lock className="w-4 h-4" />
            <span>Secure Access</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold font-display text-white">
            {mode === 'google'
              ? 'Sign in with Google'
              : mode === 'login'
              ? 'Sign in with Email'
              : mode === 'register'
              ? 'Create Companion Account'
              : 'Direct Nuvio / Supabase Login'}
          </h2>
          <p className="text-xs text-zinc-400">
            {mode === 'google'
              ? 'One-click personal Google login with Trakt-level cloud sync'
              : mode === 'supabase'
              ? 'Login with your Gmail and password into your Nuvio Supabase backend'
              : 'Synchronize your watch history and recommendations across sessions'}
          </p>
        </div>

        {/* Prominent Quick Google Sign-In Button */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => handleGoogleLogin('anipunchyt@gmail.com')}
            className="w-full py-3 px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 font-bold text-xs sm:text-sm transition-all shadow-lg flex items-center justify-center gap-3 cursor-pointer active:scale-98 disabled:opacity-50"
          >
            {/* Google G SVG */}
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Continue as anipunchyt@gmail.com</span>
          </button>
        </div>

        {/* Divider */}
        <div className="relative flex items-center justify-center">
          <div className="w-full border-t border-white/10" />
          <span className="absolute px-3 bg-[#131510] text-[11px] font-mono uppercase tracking-wider text-zinc-500">
            or choose method
          </span>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 p-1 bg-black/40 border border-white/5 rounded-xl">
          <button
            type="button"
            onClick={() => { setMode('google'); setError(null); }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              mode === 'google' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Google
          </button>
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              mode === 'login' ? 'bg-amber-400 text-black font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Email
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(null); }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              mode === 'register' ? 'bg-amber-400 text-black font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Register
          </button>
          <button
            type="button"
            onClick={() => { setMode('supabase'); setError(null); }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1 ${
              mode === 'supabase' ? 'bg-emerald-500 text-black font-bold' : 'text-emerald-400 hover:text-emerald-300'
            }`}
          >
            <Database className="w-3 h-3" />
            <span>Supabase</span>
          </button>
        </div>

        {/* Error banner */}
        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-300 text-xs">
            {error}
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {mode === 'google' && (
            <div className="flex flex-col gap-3">
              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-amber-400 text-xs font-bold font-mono">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Google Account Ready</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Sign in instantly with your Google account to track anime, movies, and sync with Trakt & Nuvio companion feeds.
                </p>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-400">Google Email</label>
                <div className="relative flex items-center">
                  <Mail className="absolute left-3 w-4 h-4 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="anipunchyt@gmail.com"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>
          )}

          {mode === 'register' && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-zinc-400">Display Name</label>
              <div className="relative flex items-center">
                <User className="absolute left-3 w-4 h-4 text-zinc-500" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="AniPunch"
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
          )}

          {mode === 'supabase' && (
            <div className="flex flex-col gap-2">
              <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/20 text-[11px] text-emerald-200/90 leading-relaxed">
                <span className="font-bold text-emerald-400 block mb-0.5">Nuvio Repository Auth Architecture</span>
                Nuvio uses standard Supabase GoTrue authentication. Just enter your Nuvio Gmail and password to connect your database session.
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400">Nuvio Supabase Endpoint</label>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setSupabaseUrl('https://api.nuvio.tv')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                        supabaseUrl === 'https://api.nuvio.tv'
                          ? 'bg-emerald-500 text-black font-bold'
                          : 'bg-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      Official (api.nuvio.tv)
                    </button>
                  </div>
                </div>

                <div className="relative flex items-center">
                  <Database className="absolute left-3 w-4 h-4 text-emerald-400" />
                  <input
                    type="url"
                    required
                    value={supabaseUrl}
                    onChange={e => setSupabaseUrl(e.target.value)}
                    placeholder="https://api.nuvio.tv"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>
            </div>
          )}

          {mode !== 'google' && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-400">
                  {mode === 'supabase' ? 'Gmail / Supabase Email' : 'Email Address'}
                </label>
                <div className="relative flex items-center">
                  <Mail className="absolute left-3 w-4 h-4 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="anipunchyt@gmail.com"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-400">Password</label>
                <div className="relative flex items-center">
                  <Lock className="absolute left-3 w-4 h-4 text-zinc-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className={`mt-2 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-black transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 cursor-pointer ${
              mode === 'google'
                ? 'bg-white hover:bg-zinc-200'
                : mode === 'supabase'
                ? 'bg-emerald-400 hover:bg-emerald-300'
                : 'bg-amber-400 hover:bg-amber-300'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {isLoading
                ? 'Authenticating...'
                : mode === 'google'
                ? 'Sign In with Google'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                ? 'Create Account'
                : 'Connect with Supabase'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
