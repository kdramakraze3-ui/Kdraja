import React, { useState } from 'react';
import { X, Plus, Check, Lock, ShieldCheck, Settings2 } from 'lucide-react';
import { Profile } from '../../types/index.js';
import { ProfileAvatar } from '../common/ProfileAvatar.js';
import { isValidProfilePin } from '../../utils/nuvioFeatures.js';

interface ProfileSelectorModalProps {
  profiles: Profile[];
  currentProfile: Profile;
  isOpen: boolean;
  onClose: () => void;
  onSelectProfile: (profileId: string, pin?: string) => Promise<{ success?: boolean; error?: string; pinRequired?: boolean } | void> | void;
  onCreateProfile: (name: string, avatar: string, isKids?: boolean, pin?: string) => void;
  onUpdateProfile?: (data: { profileId: string; name?: string; avatar?: string; isKids?: boolean; pin?: string | null }) => Promise<{ success?: boolean; error?: string } | void> | void;
}

export const ProfileSelectorModal: React.FC<ProfileSelectorModalProps> = ({
  profiles,
  currentProfile,
  isOpen,
  onClose,
  onSelectProfile,
  onCreateProfile,
  onUpdateProfile
}) => {
  const [mode, setMode] = useState<'select' | 'add' | 'manage' | 'pin'>('select');
  const [newProfileName, setNewProfileName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('pineapple');
  const [newProfilePin, setNewProfilePin] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [pinTarget, setPinTarget] = useState<Profile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editTarget, setEditTarget] = useState<Profile | null>(null);
  const [editName, setEditName] = useState('');
  const [editAvatar, setEditAvatar] = useState('pineapple');
  const [editPin, setEditPin] = useState('');
  const [removePin, setRemovePin] = useState(false);

  if (!isOpen) return null;

  const resetToSelect = () => {
    setMode('select');
    setFormError(null);
    setPinError(null);
    setPinInput('');
    setPinTarget(null);
    setEditTarget(null);
    setEditPin('');
    setRemovePin(false);
  };

  const handleProfileClick = async (prof: Profile) => {
    if (mode === 'manage') {
      setEditTarget(prof);
      setEditName(prof.name);
      setEditAvatar(prof.avatar || 'pineapple');
      setEditPin('');
      setRemovePin(false);
      setFormError(null);
      return;
    }

    if (prof.hasPin && prof.id !== currentProfile.id) {
      setPinTarget(prof);
      setPinInput('');
      setPinError(null);
      setMode('pin');
      return;
    }

    const res = await onSelectProfile(prof.id);
    if (res && res.pinRequired) {
      setPinTarget(prof);
      setPinInput('');
      setPinError(res.error || 'Enter 4-digit PIN');
      setMode('pin');
      return;
    }
    onClose();
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTarget) return;
    if (!isValidProfilePin(pinInput)) {
      setPinError('Enter a 4-digit PIN.');
      return;
    }
    setIsSubmitting(true);
    setPinError(null);
    try {
      const res = await onSelectProfile(pinTarget.id, pinInput.trim());
      if (res && res.success === false) {
        setPinError(res.error || 'Incorrect PIN. Try again.');
        return;
      }
      resetToSelect();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) {
      setFormError('Profile name is required.');
      return;
    }
    const cleanPin = newProfilePin.trim();
    if (cleanPin && !isValidProfilePin(cleanPin)) {
      setFormError('PIN must be exactly 4 digits.');
      return;
    }
    setFormError(null);
    onCreateProfile(newProfileName.trim(), selectedAvatar, false, cleanPin || undefined);
    setNewProfileName('');
    setNewProfilePin('');
    setMode('select');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || !onUpdateProfile) return;
    if (!editName.trim()) {
      setFormError('Profile name is required.');
      return;
    }
    const cleanPin = editPin.trim();
    if (!removePin && cleanPin && !isValidProfilePin(cleanPin)) {
      setFormError('PIN must be exactly 4 digits.');
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      const payload: {
        profileId: string;
        name: string;
        avatar: string;
        pin?: string | null;
      } = {
        profileId: editTarget.id,
        name: editName.trim(),
        avatar: editAvatar
      };
      if (removePin) payload.pin = null;
      else if (cleanPin) payload.pin = cleanPin;

      const res = await onUpdateProfile(payload);
      if (res && res.success === false) {
        setFormError(res.error || 'Could not update profile.');
        return;
      }
      setEditTarget(null);
      setEditPin('');
      setRemovePin(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profile selector and PIN manager"
      onClick={() => {
        resetToSelect();
        onClose();
      }}
      className="fixed inset-0 z-50 bg-[#050b08]/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-2xl flex flex-col items-center text-center relative"
      >
        <button
          type="button"
          onClick={() => {
            resetToSelect();
            onClose();
          }}
          aria-label="Close profile selector"
          className="fixed top-6 right-6 w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold font-display text-white tracking-tight mb-8">
          {mode === 'manage'
            ? 'Manage Profiles'
            : mode === 'pin'
            ? 'Enter Profile PIN'
            : mode === 'add'
            ? 'Create Profile'
            : "Who's watching?"}
        </h1>

        {(mode === 'select' || mode === 'manage') && !editTarget && (
          <>
            <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-8 mb-10">
              {profiles.map(prof => {
                const isSelected = prof.id === currentProfile.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => handleProfileClick(prof)}
                    className="group flex flex-col items-center gap-3 cursor-pointer focus:outline-none"
                  >
                    <div className="relative">
                      <ProfileAvatar
                        avatar={prof.avatar}
                        name={prof.name}
                        size="xl"
                        className={`transition-transform duration-200 group-hover:scale-105 group-hover:border-amber-400 shadow-xl ${
                          mode === 'manage' ? 'opacity-80 group-hover:opacity-100' : ''
                        }`}
                      />
                      {mode === 'manage' ? (
                        <div className="absolute inset-0 rounded-xl bg-black/50 flex items-center justify-center text-white">
                          <Settings2 className="w-7 h-7" />
                        </div>
                      ) : isSelected ? (
                        <div className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-400 text-black flex items-center justify-center border-2 border-[#050b08]">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      ) : null}
                      {prof.hasPin && (
                        <div
                          className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-zinc-900 text-amber-400 flex items-center justify-center border border-amber-400/40"
                          title="PIN Protected"
                        >
                          <Lock className="w-3 h-3" />
                        </div>
                      )}
                    </div>
                    <span className="text-sm sm:text-base font-semibold text-zinc-400 group-hover:text-white transition-colors">
                      {prof.name}
                    </span>
                  </button>
                );
              })}

              {mode === 'select' && (
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setMode('add');
                  }}
                  className="group flex flex-col items-center gap-3 cursor-pointer focus:outline-none"
                >
                  <div className="w-24 h-24 rounded-xl border-2 border-dashed border-zinc-700 group-hover:border-amber-400 flex items-center justify-center text-zinc-500 group-hover:text-amber-400 transition-colors">
                    <Plus className="w-10 h-10" />
                  </div>
                  <span className="text-sm sm:text-base font-semibold text-zinc-500 group-hover:text-zinc-300 transition-colors">
                    Add Profile
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 flex-wrap justify-center">
              {onUpdateProfile && (
                <button
                  type="button"
                  onClick={() => setMode(mode === 'manage' ? 'select' : 'manage')}
                  className={`px-6 py-2 rounded-lg border text-xs sm:text-sm font-semibold tracking-wider uppercase transition-colors cursor-pointer ${
                    mode === 'manage'
                      ? 'bg-amber-400 border-amber-400 text-black font-bold'
                      : 'border-white/20 text-zinc-300 hover:text-white hover:border-white'
                  }`}
                >
                  {mode === 'manage' ? 'Done' : 'Manage Profiles & PINs'}
                </button>
              )}
              {mode === 'select' && (
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setMode('add');
                  }}
                  className="px-6 py-2 rounded-lg border border-white/20 text-xs sm:text-sm font-semibold tracking-wider uppercase text-zinc-400 hover:text-white hover:border-white transition-colors cursor-pointer"
                >
                  Add New Profile
                </button>
              )}
            </div>
          </>
        )}

        {mode === 'pin' && pinTarget && (
          <form
            onSubmit={handlePinSubmit}
            className="w-full max-w-sm p-6 rounded-2xl bg-[#151812] border border-white/10 flex flex-col gap-5 text-left"
          >
            <div className="flex items-center gap-3">
              <ProfileAvatar avatar={pinTarget.avatar} name={pinTarget.name} size="md" />
              <div>
                <p className="text-sm font-bold text-white">{pinTarget.name}</p>
                <p className="text-xs text-zinc-400">This profile is locked with a 4-digit PIN.</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="profile-pin-unlock" className="text-xs font-semibold text-zinc-300">
                4-Digit PIN
              </label>
              <input
                id="profile-pin-unlock"
                type="password"
                inputMode="numeric"
                maxLength={4}
                autoFocus
                value={pinInput}
                onChange={e => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full px-4 py-3 rounded-lg bg-black/50 border border-white/15 text-center text-2xl tracking-[0.6em] font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-amber-400"
              />
            </div>

            {pinError && (
              <p role="alert" className="text-xs text-rose-400 font-medium">
                {pinError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={resetToSelect}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-amber-400 text-black hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Checking...' : 'Unlock Profile'}
              </button>
            </div>
          </form>
        )}

        {mode === 'manage' && editTarget && (
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md p-6 rounded-2xl bg-[#151812] border border-white/10 flex flex-col gap-5 text-left"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold font-display text-white">Edit Profile & PIN</h2>
              {editTarget.hasPin && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" /> PIN active
                </span>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-zinc-400">Choose Avatar</label>
              <div className="flex items-center gap-3">
                {['pineapple', 'film-reel', 'director'].map(av => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setEditAvatar(av)}
                    className={`p-1 rounded-xl transition-all cursor-pointer ${
                      editAvatar === av ? 'ring-2 ring-amber-400 scale-105' : 'opacity-60 hover:opacity-100'
                    }`}
                  >
                    <ProfileAvatar avatar={av} name={av} size="lg" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="edit-profile-name" className="text-xs font-semibold text-zinc-400">
                Profile Name
              </label>
              <input
                id="edit-profile-name"
                type="text"
                required
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="edit-profile-pin" className="text-xs font-semibold text-zinc-400">
                {editTarget.hasPin ? 'New 4-Digit PIN (optional)' : 'Set 4-Digit PIN Lock (optional)'}
              </label>
              <input
                id="edit-profile-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                disabled={removePin}
                value={editPin}
                onChange={e => setEditPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4 digits"
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm font-mono tracking-widest text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400 disabled:opacity-40"
              />
              {editTarget.hasPin && (
                <label className="inline-flex items-center gap-2 text-xs text-zinc-300 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removePin}
                    onChange={e => {
                      setRemovePin(e.target.checked);
                      if (e.target.checked) setEditPin('');
                    }}
                  />
                  Remove PIN lock from this profile
                </label>
              )}
            </div>

            {formError && (
              <p role="alert" className="text-xs text-rose-400 font-medium">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-amber-400 text-black hover:bg-amber-300 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}

        {mode === 'add' && (
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md p-6 rounded-2xl bg-[#151812] border border-white/10 flex flex-col gap-5 text-left"
          >
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-zinc-400">Choose Avatar</label>
              <div className="flex items-center gap-3">
                {['pineapple', 'film-reel', 'director'].map(av => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setSelectedAvatar(av)}
                    className={`p-1 rounded-xl transition-all cursor-pointer ${
                      selectedAvatar === av ? 'ring-2 ring-amber-400 scale-105' : 'opacity-60 hover:opacity-100'
                    }`}
                  >
                    <ProfileAvatar avatar={av} name={av} size="lg" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="new-profile-name" className="text-xs font-semibold text-zinc-400">
                Profile Name
              </label>
              <input
                id="new-profile-name"
                type="text"
                required
                value={newProfileName}
                onChange={e => setNewProfileName(e.target.value)}
                placeholder="e.g. Pineapple Cinema, Kids, Guest"
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="new-profile-pin" className="text-xs font-semibold text-zinc-400">
                Optional 4-Digit PIN Lock
              </label>
              <input
                id="new-profile-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newProfilePin}
                onChange={e => setNewProfilePin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Leave blank for no PIN"
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm font-mono tracking-widest text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            {formError && (
              <p role="alert" className="text-xs text-rose-400 font-medium">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={resetToSelect}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-xs font-bold bg-amber-400 text-black hover:bg-amber-300 transition-colors shadow-md cursor-pointer"
              >
                Save Profile
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
