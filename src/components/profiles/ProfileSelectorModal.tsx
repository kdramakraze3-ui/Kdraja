import React, { useState } from 'react';
import { X, Plus, Check } from 'lucide-react';
import { Profile } from '../../types/index.js';
import { ProfileAvatar } from '../common/ProfileAvatar.js';

interface ProfileSelectorModalProps {
  profiles: Profile[];
  currentProfile: Profile;
  isOpen: boolean;
  onClose: () => void;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (name: string, avatar: string) => void;
}

export const ProfileSelectorModal: React.FC<ProfileSelectorModalProps> = ({
  profiles,
  currentProfile,
  isOpen,
  onClose,
  onSelectProfile,
  onCreateProfile
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('pineapple');

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    onCreateProfile(newProfileName.trim(), selectedAvatar);
    setNewProfileName('');
    setIsAdding(false);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#050b08]/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-2xl flex flex-col items-center text-center"
      >
        {/* Top Dismiss */}
        <button
          onClick={onClose}
          className="absolute top-6 right-6 w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Netflix-style Header */}
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold font-display text-white tracking-tight mb-8">
          Who's watching?
        </h1>

        {!isAdding ? (
          <>
            {/* Profile Grid */}
            <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-8 mb-10">
              {profiles.map(prof => {
                const isSelected = prof.id === currentProfile.id;
                return (
                  <button
                    key={prof.id}
                    onClick={() => {
                      onSelectProfile(prof.id);
                      onClose();
                    }}
                    className="group flex flex-col items-center gap-3 cursor-pointer focus:outline-none"
                  >
                    <div className="relative">
                      <ProfileAvatar
                        avatar={prof.avatar}
                        name={prof.name}
                        size="xl"
                        className="transition-transform duration-200 group-hover:scale-105 group-hover:border-amber-400 shadow-xl"
                      />
                      {isSelected && (
                        <div className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-400 text-black flex items-center justify-center border-2 border-[#050b08]">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <span className="text-sm sm:text-base font-semibold text-zinc-400 group-hover:text-white transition-colors">
                      {prof.name}
                    </span>
                  </button>
                );
              })}

              {/* Add Profile button */}
              <button
                onClick={() => setIsAdding(true)}
                className="group flex flex-col items-center gap-3 cursor-pointer focus:outline-none"
              >
                <div className="w-24 h-24 rounded-xl border-2 border-dashed border-zinc-700 group-hover:border-amber-400 flex items-center justify-center text-zinc-500 group-hover:text-amber-400 transition-colors">
                  <Plus className="w-10 h-10" />
                </div>
                <span className="text-sm sm:text-base font-semibold text-zinc-500 group-hover:text-zinc-300 transition-colors">
                  Add Profile
                </span>
              </button>
            </div>

            {/* Manage Profile pill */}
            <button
              onClick={() => setIsAdding(true)}
              className="px-6 py-2 rounded-lg border border-white/20 text-xs sm:text-sm font-semibold tracking-wider uppercase text-zinc-400 hover:text-white hover:border-white transition-colors"
            >
              Add New Profile
            </button>
          </>
        ) : (
          /* Create Profile Form */
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md p-6 rounded-2xl bg-[#151812] border border-white/10 flex flex-col gap-5 text-left"
          >
            <h2 className="text-xl font-bold font-display text-white">Create Profile</h2>

            {/* Avatar Selector */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-zinc-400">Choose Avatar</label>
              <div className="flex items-center gap-3">
                {['pineapple', 'film-reel', 'director'].map(av => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setSelectedAvatar(av)}
                    className={`p-1 rounded-xl transition-all ${
                      selectedAvatar === av ? 'ring-2 ring-amber-400 scale-105' : 'opacity-60 hover:opacity-100'
                    }`}
                  >
                    <ProfileAvatar avatar={av} name={av} size="lg" />
                  </button>
                ))}
              </div>
            </div>

            {/* Name Input */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-zinc-400">Profile Name</label>
              <input
                type="text"
                required
                value={newProfileName}
                onChange={e => setNewProfileName(e.target.value)}
                placeholder="e.g. Pineapple Cinema, Kids, Guest"
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-xs font-bold bg-amber-400 text-black hover:bg-amber-300 transition-colors shadow-md"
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
