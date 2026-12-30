import React, { useState } from 'react';
import { Download, Monitor, Smartphone, Globe, Check, Copy, ExternalLink, X } from 'lucide-react';

interface LocalInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string) => void;
}

export const LocalInstallModal: React.FC<LocalInstallModalProps> = ({
  isOpen,
  onClose,
  showToast
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopyCommand = () => {
    navigator.clipboard.writeText('npm install && npm run dev');
    setCopied(true);
    showToast('Local run command copied to clipboard!');
    setTimeout(() => setCopied(false), 3000);
  };

  const handleInstallPWA = () => {
    // Trigger beforeinstallprompt if available or show instructions
    const promptEvent = (window as any).deferredPrompt;
    if (promptEvent) {
      promptEvent.prompt();
      promptEvent.userChoice.then((choiceResult: { outcome: string }) => {
        if (choiceResult.outcome === 'accepted') {
          showToast('Pineapple Nuvio installed successfully on your device!');
        }
        (window as any).deferredPrompt = null;
      });
    } else {
      showToast('To install: Open browser menu (⋮) and select "Install App" or "Add to Home Screen".');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-xl rounded-3xl bg-[#131510] border border-amber-200/[0.15] shadow-2xl overflow-hidden text-stone-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-amber-200/[0.08] bg-[#181b14]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display text-white">Install & Run on Local Device</h2>
              <p className="text-xs text-stone-400">Bring Pineapple Nuvio to your local phone, tablet, PC, or TV</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-stone-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 flex flex-col gap-6 max-h-[75vh] overflow-y-auto">
          {/* Option 1: PWA Native App Install */}
          <div className="p-5 rounded-2xl bg-[#181b14] border border-amber-200/[0.08] flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                  <Monitor className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Desktop & Mobile PWA App</h3>
                  <p className="text-xs text-stone-400">Install as a standalone app on Windows, Mac, iOS, or Android</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleInstallPWA}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs transition-colors cursor-pointer shadow-lg shadow-amber-400/20"
              >
                Install App
              </button>
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              Enables offline caching, native window mode, fast startup, and full screen cinema playback without browser URL bars.
            </p>
          </div>

          {/* Option 2: Android APK Companion */}
          <div className="p-5 rounded-2xl bg-[#181b14] border border-amber-200/[0.08] flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Android TV & Mobile APK</h3>
                  <p className="text-xs text-stone-400">Nuvio APK companion for Android TV boxes & phones</p>
                </div>
              </div>
              <a
                href="https://nuvioapp.space"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-white font-semibold text-xs transition-colors cursor-pointer border border-white/10"
              >
                <span>Get APK</span>
                <ExternalLink className="w-3.5 h-3.5 text-stone-400" />
              </a>
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              Download the official Nuvio APK for remote control friendly TV navigation and native streaming intents.
            </p>
          </div>

          {/* Option 3: Local Developer Source */}
          <div className="p-5 rounded-2xl bg-[#181b14] border border-amber-200/[0.08] flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Self-Host / Local Node.js Server</h3>
                  <p className="text-xs text-stone-400">Run locally on your home server or laptop</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-white font-medium text-xs transition-colors cursor-pointer border border-white/10"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-stone-400" />}
                <span>{copied ? 'Copied' : 'Copy Run Command'}</span>
              </button>
            </div>
            <div className="p-3 rounded-xl bg-black/40 font-mono text-[11px] text-amber-300 overflow-x-auto">
              npm install && npm run dev
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#181b14] border-t border-amber-200/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-white font-semibold text-xs transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
