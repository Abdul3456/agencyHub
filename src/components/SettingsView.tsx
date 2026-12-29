import React, { useState } from 'react';
import { Copy, Link2, LogOut, Moon, RefreshCw, Sun } from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { buildInviteUrl, roleLabel } from '../lib/utils';
import type { Business, Member } from '../types/meridian';

interface SettingsViewProps {
  business: Business;
  currentMember: Member;
  isDark: boolean;
  onToggleTheme: () => void;
  onUpdateBusiness: (updates: { name: string; industry: string }) => Promise<void>;
  onRegenerateInvite: () => Promise<void>;
  onCopyInvite: () => void;
  onCopyInviteLink: () => void;
  onSignOut: () => void;
}

export function SettingsView({
  business,
  currentMember,
  isDark,
  onToggleTheme,
  onUpdateBusiness,
  onRegenerateInvite,
  onCopyInvite,
  onCopyInviteLink,
  onSignOut,
}: SettingsViewProps) {
  const isOwner = currentMember.role === 'owner';
  const [name, setName] = useState(business.name);
  const [industry, setIndustry] = useState(business.industry || '');
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onUpdateBusiness({ name, industry });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em] ink-primary">
          Settings
        </h1>
        <p className="text-[13px] ink-muted mt-0.5">
          Account profile, appearance, and workspace preferences.
        </p>
      </div>

      {/* Account Summary */}
      <div className="rounded-lg surface-bg border line-border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <AvatarCircle
            src={currentMember.photoURL}
            name={currentMember.displayName}
            size="lg"
          />
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] ink-primary truncate">
              {currentMember.displayName}
            </h2>
            <p className="text-[13px] ink-muted truncate">{currentMember.email}</p>
            <p className="font-mono text-[11px] ink-muted mt-1 tabular-nums">
              {roleLabel(currentMember.role)} · {currentMember.employeeCode}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md btn-secondary text-[13px] font-medium shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>

      {/* Appearance */}
      <div className="rounded-lg surface-bg border line-border p-5 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary">
            Appearance
          </h3>
          <p className="text-[13px] ink-muted mt-0.5">
            Switch between Warm Paper Light and Deep Charcoal Dark.
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-md btn-secondary text-[13px] font-medium shrink-0"
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
        </button>
      </div>

      {/* Owner Workspace Controls */}
      {isOwner && (
        <>
          <form onSubmit={handleSave} className="rounded-lg surface-bg border line-border p-5 space-y-4">
            <h3 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary">
              Workspace details
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-[12px] ink-muted mb-1">
                  Organization name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md ui-input text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] ink-muted mb-1">Industry</label>
                <input
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full px-3 py-2 rounded-md ui-input text-[13px]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-md btn-primary text-[13px] font-medium"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </form>

          <div className="rounded-lg surface-bg border line-border p-5 space-y-4">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary">
                Employee invite link &amp; code
              </h3>
              <p className="text-[13px] ink-muted mt-0.5">
                Anyone who signs in with Google using this link joins automatically as an Employee. You can promote them to Manager anytime in Team.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  readOnly
                  value={buildInviteUrl(business.inviteCode)}
                  aria-label="Employee invite link"
                  className="flex-1 px-3 py-2 rounded-md ui-input font-mono text-[12px] ink-muted select-all"
                />
                <button
                  type="button"
                  onClick={onCopyInviteLink}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md btn-primary text-[12.5px] font-medium shrink-0"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Copy link</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[12px] ink-muted mr-1">Token:</span>
                <span className="font-mono text-[13px] font-semibold tracking-wider px-2.5 py-1 rounded-md subtle-bg border line-border ink-primary tabular-nums">
                  {business.inviteCode}
                </span>
                <button
                  type="button"
                  onClick={onCopyInvite}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md btn-secondary text-[12px] font-medium"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy code</span>
                </button>
                <button
                  type="button"
                  onClick={onRegenerateInvite}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md btn-secondary text-[12px] font-medium"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Rotate</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
