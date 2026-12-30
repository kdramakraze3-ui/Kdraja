import React, { useState, useEffect } from 'react';
import { ShieldCheck, Lock, KeyRound, Eye, EyeOff, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../../services/api.js';
import { OwnerAuthStatus } from '../../types/index.js';

interface OwnerSecurityPanelProps {
  onLockApp?: () => void;
}

export const OwnerSecurityPanel: React.FC<OwnerSecurityPanelProps> = ({ onLockApp }) => {
  const [authStatus, setAuthStatus] = useState<OwnerAuthStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showChangeForm, setShowChangeForm] = useState(false);

  // Change Password Form State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newOwnerId, setNewOwnerId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const fetchStatus = async () => {
    setIsLoading(true);
    try {
      const status = await api.getOwnerAuthStatus();
      setAuthStatus(status);
      if (status.ownerId) {
        setNewOwnerId(status.ownerId);
      }
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!currentPassword) {
      setFormError('Current password is required.');
      return;
    }

    const trimmedId = newOwnerId.trim();
    if (!trimmedId) {
      setFormError('New Owner ID cannot be blank.');
      return;
    }

    if (newPassword.length < 8) {
      setFormError('New password must be at least 8 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setFormError('New passwords do not match.');
      return;
    }

    setIsUpdating(true);
    try {
      const res = await api.changeOwnerPassword(currentPassword, trimmedId, newPassword);
      if (res.ok) {
        setFormSuccess('Owner credentials successfully updated.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setShowChangeForm(false);
        fetchStatus();
      } else {
        setFormError(res.error || 'Failed to update credentials. Please check your current password.');
      }
    } catch (err: any) {
      setFormError(err.message || 'Error communicating with authentication server.');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-amber-400/30 flex flex-col gap-6 shadow-2xl relative overflow-hidden">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-400 border border-amber-400/30 flex items-center justify-center font-bold">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold font-display text-white">
                Owner ID &amp; Password Protection
              </h2>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border bg-emerald-500/15 text-emerald-300 border-emerald-500/30 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Vault Active</span>
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Protects private API keys (MDBList, Simkl, TMDB), watch history, and account tokens from unauthorized viewers.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          {onLockApp && (
            <button
              type="button"
              onClick={onLockApp}
              className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock App Now</span>
            </button>
          )}
        </div>
      </div>

      {/* Status Details */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-1">
          <span className="text-[11px] font-mono text-zinc-400">Current Owner ID</span>
          <span className="text-sm font-bold text-amber-300 font-mono">
            {authStatus?.ownerId || 'owner'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-1">
          <span className="text-[11px] font-mono text-zinc-400">Authentication Mode</span>
          <span className="text-sm font-bold text-zinc-200 capitalize">
            {authStatus?.mode === 'env' ? 'Environment (Override)' : 'Personal Vault (Scrypt)'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-1">
          <span className="text-[11px] font-mono text-zinc-400">Session Memory</span>
          <span className="text-sm font-bold text-emerald-400 flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>RAM Only (Auto-locks on close)</span>
          </span>
        </div>
      </div>

      {/* Change Password Toggle & Form */}
      <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-400">
              Need to update your Owner ID or Master Password?
            </span>
            <button
              type="button"
              onClick={() => {
                setShowChangeForm(p => !p);
                setFormError(null);
                setFormSuccess(null);
              }}
              className="text-xs text-amber-400 hover:text-amber-300 font-semibold cursor-pointer underline underline-offset-2 transition-colors"
            >
              {showChangeForm ? 'Cancel Edit' : 'Change Owner Credentials'}
            </button>
          </div>

          {formSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{formSuccess}</span>
            </div>
          )}

          {showChangeForm && (
            <form onSubmit={handleChangeCredentials} className="p-4 rounded-xl bg-black/50 border border-white/10 flex flex-col gap-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-300">Current Password</label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    required
                    disabled={isUpdating}
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-300">New Owner ID</label>
                  <input
                    type="text"
                    value={newOwnerId}
                    onChange={e => setNewOwnerId(e.target.value)}
                    placeholder="owner"
                    required
                    disabled={isUpdating}
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-300">New Password</label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    required
                    disabled={isUpdating}
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-300">Confirm New Password</label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Re-type new password"
                    required
                    disabled={isUpdating}
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setShowPasswords(p => !p)}
                  className="text-xs text-zinc-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPasswords ? 'Hide' : 'Reveal'} Passwords</span>
                </button>

                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-xs transition-all cursor-pointer shadow-lg shadow-amber-400/20 disabled:opacity-50"
                >
                  {isUpdating ? 'Updating...' : 'Save New Credentials'}
                </button>
              </div>
            </form>
          )}
      </div>
    </div>
  );
};
