import type { FormEvent } from 'react';
import { Loader2, Play, Sparkles } from 'lucide-react';
import { ORDER_PRESETS } from '../types/agent';

interface OrderComposerProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  onRunAgent: () => void;
  isRunning: boolean;
}

export function OrderComposer({
  prompt,
  onPromptChange,
  onRunAgent,
  isRunning,
}: OrderComposerProps) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (prompt.trim() && !isRunning) {
      onRunAgent();
    }
  };

  return (
    <section className="rounded-2xl border border-[#E8E1D9] bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#1E1B18]">
            Order Composer
          </h2>
          <p className="mt-0.5 text-xs text-[#5C5248]">
            Craft an artisan dessert request or test a guardrail scenario.
          </p>
        </div>
        <span className="rounded-full border border-[#E8E1D9] bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5C5248]">
          ReAct
        </span>
      </div>

      {/* Preset Pills */}
      <div className="mb-4">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5C5248]">
          <Sparkles className="h-3 w-3 text-[#C87D32]" />
          Quick Presets
        </div>
        <div className="flex flex-wrap gap-2">
          {ORDER_PRESETS.map((preset) => {
            const isSelected = prompt.trim() === preset.prompt.trim();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onPromptChange(preset.prompt)}
                className={`group inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  isSelected
                    ? 'border-[#C87D32] bg-amber-50/70 text-[#1E1B18] shadow-sm'
                    : 'border-[#E8E1D9] bg-[#FAF8F5] text-[#1E1B18] hover:border-[#C87D32]/60 hover:bg-amber-50/40'
                }`}
              >
                <span>{preset.label}</span>
                <span className="rounded-full bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#5C5248] ring-1 ring-[#E8E1D9] group-hover:text-[#1E1B18]">
                  {preset.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder="e.g., Order one scoop of Madagascar Vanilla with Salted Caramel for Alex."
            className="w-full resize-y rounded-xl border border-[#E8E1D9] bg-[#FAF8F5]/70 px-3.5 py-3 text-sm leading-relaxed text-[#1E1B18] outline-none transition placeholder:text-[#5C5248]/50 focus:border-[#C87D32] focus:bg-white focus:ring-4 focus:ring-[#C87D32]/15"
          />
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#5C5248]">
            <span>10% artisan discount applies automatically on orders ≥ $25.00</span>
            <span className="font-mono">{prompt.length} chars</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={isRunning || !prompt.trim()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1E1B18] to-[#3B2E25] px-4 py-3 text-sm font-semibold text-[#FAF8F5] shadow-sm transition hover:from-[#2C2621] hover:to-[#4B3A2E] focus:outline-none focus:ring-4 focus:ring-[#C87D32]/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isRunning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Running Order Agent…
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current text-amber-200" />
              Run Order Agent
            </>
          )}
        </button>
      </form>
    </section>
  );
}
