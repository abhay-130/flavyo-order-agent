import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, IceCreamCone, KeyRound, Search } from 'lucide-react';

interface TopBarProps {
  reviewerToken: string;
  onReviewerTokenChange: (token: string) => void;
  onLookupThread: (threadId: string) => void;
  isLoadingThread: boolean;
  demoMode: boolean;
  onToggleDemoMode: (enabled: boolean) => void;
}

export function TopBar({
  reviewerToken,
  onReviewerTokenChange,
  onLookupThread,
  isLoadingThread,
  demoMode,
  onToggleDemoMode,
}: TopBarProps) {
  const [threadQuery, setThreadQuery] = useState('');
  const [showToken, setShowToken] = useState(false);

  const handleLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = threadQuery.trim();
    if (trimmed) {
      onLookupThread(trimmed);
    }
  };

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[#E8E1D9] bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-6 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Branded Flavyo Ice-Cream Badge */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E1B18] to-[#4A3B31] text-[#FAF8F5] shadow-sm ring-1 ring-[#E8E1D9]">
            <IceCreamCone className="h-5 w-5 text-amber-200" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-lg font-bold tracking-tight text-[#1E1B18]">
                Flavyo Order Agent
              </h1>
              <span className="hidden rounded-full border border-[#E8E1D9] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#5C5248] sm:inline-block">
                Artisan Parlor Console
              </span>
            </div>
            <p className="text-xs text-[#5C5248]">
              Checkpointed ReAct ordering &amp; human approval runtime
            </p>
          </div>
        </div>

        {/* Compact Horizontal Control Strip */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* X-Reviewer-Token Pill Input */}
          <label className="flex items-center gap-1.5 rounded-full border border-[#E8E1D9] bg-[#FAF8F5] px-3 py-1.5 shadow-sm transition focus-within:border-[#C87D32] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#C87D32]/20">
            <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#5C5248]" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5C5248]">
              Token
            </span>
            <input
              type={showToken ? 'text' : 'password'}
              value={reviewerToken}
              onChange={(e) => onReviewerTokenChange(e.target.value)}
              placeholder="X-Reviewer-Token"
              aria-label="X-Reviewer-Token"
              className="w-28 bg-transparent font-mono text-xs text-[#1E1B18] outline-none placeholder:text-[#5C5248]/50 sm:w-36"
            />
            <button
              type="button"
              onClick={() => setShowToken((prev) => !prev)}
              className="text-[#5C5248] transition hover:text-[#1E1B18]"
              title={showToken ? 'Hide token' : 'Show token'}
            >
              {showToken ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
            </button>
          </label>

          {/* thread_id Lookup Input + Load Button */}
          <form
            onSubmit={handleLookupSubmit}
            className="flex items-center rounded-full border border-[#E8E1D9] bg-[#FAF8F5] p-1 shadow-sm transition focus-within:border-[#C87D32] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#C87D32]/20"
          >
            <Search className="ml-2.5 h-3.5 w-3.5 shrink-0 text-[#5C5248]" />
            <input
              type="text"
              value={threadQuery}
              onChange={(e) => setThreadQuery(e.target.value)}
              placeholder="thread_id…"
              aria-label="Lookup thread_id"
              className="w-28 bg-transparent px-2 py-0.5 font-mono text-xs text-[#1E1B18] outline-none placeholder:text-[#5C5248]/50 sm:w-36"
            />
            <button
              type="submit"
              disabled={isLoadingThread || !threadQuery.trim()}
              className="rounded-full bg-[#1E1B18] px-3 py-1 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#3A332D] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isLoadingThread ? 'Loading…' : 'Load'}
            </button>
          </form>

          {/* Styled Toggle Switch for Demo Mock Mode */}
          <button
            type="button"
            role="switch"
            aria-checked={demoMode}
            onClick={() => onToggleDemoMode(!demoMode)}
            className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm transition ${
              demoMode
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-[#E8E1D9] bg-white text-[#5C5248] hover:text-[#1E1B18]'
            }`}
          >
            <span>Demo Mock Mode</span>
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                demoMode ? 'bg-amber-500' : 'bg-[#D7CFC5]'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform ${
                  demoMode ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
