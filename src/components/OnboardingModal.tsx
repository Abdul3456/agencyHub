import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';

interface OnboardingModalProps {
  user: User;
  initialInviteCode?: string;
  onCreateWorkspace: (name: string, industry: string) => Promise<void>;
  onJoinWorkspace: (code: string, role: 'manager' | 'employee', title: string) => Promise<void>;
  onSignOut: () => void;
}

export function OnboardingModal({
  user,
  initialInviteCode,
  onCreateWorkspace,
  onJoinWorkspace,
  onSignOut,
}: OnboardingModalProps) {
  const [mode, setMode] = useState<'create' | 'join'>(initialInviteCode ? 'join' : 'create');
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInviteCode || '');
  const [joinRole, setJoinRole] = useState<'manager' | 'employee'>('employee');
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'create') {
        if (!businessName.trim()) throw new Error('Enter a workspace name.');
        await onCreateWorkspace(businessName, industry);
      } else {
        if (!inviteCode.trim()) throw new Error('Enter your workspace invite code.');
        await onJoinWorkspace(inviteCode, joinRole, title);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete setup.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen canvas-bg ink-primary flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl surface-bg border line-border p-7">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.02em]">Set up your workspace</h1>
            <p className="text-[13px] ink-muted mt-1 leading-relaxed">
              No workspace found for <span className="font-mono text-[12px] ink-primary">{user.email}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="p-1.5 rounded-md ink-muted hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 p-1 rounded-lg subtle-bg border line-border mb-5">
          {(['create', 'join'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError('');
              }}
              className={`py-1.5 rounded-md text-[13px] font-medium transition-colors ${
                mode === tab
                  ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'ink-muted hover:text-[var(--text-primary)]'
              }`}
            >
              {tab === 'create' ? 'Create workspace' : 'Join with code'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'create' ? (
            <>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1.5">Organization name</label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Northstar Logistics"
                  className="w-full px-3 py-2 rounded-md ui-input text-[14px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1.5">
                  Industry <span className="font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="Operations, Design, Engineering"
                  className="w-full px-3 py-2 rounded-md ui-input text-[14px]"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1.5">Invite code</label>
                <input
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="MRD-4K9P"
                  className="w-full px-3 py-2 rounded-md ui-input font-mono text-[14px] uppercase"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1.5">Role</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['employee', 'manager'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setJoinRole(r)}
                      className={`py-2 rounded-md border text-[13px] font-medium transition-colors ${
                        joinRole === r
                          ? 'border-[var(--text-primary)] subtle-bg ink-primary'
                          : 'line-border ink-muted hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {r === 'manager' ? 'Manager' : 'Employee'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1.5">Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={joinRole === 'manager' ? 'Operations Manager' : 'Product Designer'}
                  className="w-full px-3 py-2 rounded-md ui-input text-[14px]"
                />
              </div>
            </>
          )}

          {error && <p className="text-[12px] text-[#DC2626] dark:text-[#F87171]">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-md btn-primary text-[14px] font-medium"
          >
            {submitting
              ? 'Preparing workspace...'
              : mode === 'create'
                ? 'Create workspace'
                : 'Join workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}
