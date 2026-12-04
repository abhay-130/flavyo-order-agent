import { useState } from 'react';
import {
  Check,
  Loader2,
  Receipt,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import type { AgentState, OrderLineItem } from '../types/agent';

interface ApprovalCardProps {
  agentState: AgentState;
  hasToken: boolean;
  isSubmitting: boolean;
  onApprove: (note: string) => void;
  onReject: (note: string) => void;
}

interface QuoteSummary {
  subtotal?: number;
  discount?: number;
  discount_reason?: string | null;
  total?: number;
}

function extractQuoteFromTrace(state: AgentState): QuoteSummary | null {
  for (let i = state.trace.length - 1; i >= 0; i -= 1) {
    const step = state.trace[i];
    if (
      step.kind === 'tool' &&
      step.tool_name === 'calculate_order_quote' &&
      step.result &&
      typeof step.result === 'object'
    ) {
      const r = step.result as Record<string, unknown>;
      if (r.ok === true) {
        return {
          subtotal: typeof r.subtotal === 'number' ? r.subtotal : undefined,
          discount: typeof r.discount === 'number' ? r.discount : undefined,
          discount_reason:
            typeof r.discount_reason === 'string' ? r.discount_reason : null,
          total: typeof r.total === 'number' ? r.total : undefined,
        };
      }
    }
  }
  return null;
}

export function ApprovalCard({
  agentState,
  hasToken,
  isSubmitting,
  onApprove,
  onReject,
}: ApprovalCardProps) {
  const [reviewerNote, setReviewerNote] = useState('');

  const pending = agentState.pending_tool ?? agentState.pending_tool_call;
  if (
    agentState.status !== 'pending_approval' ||
    !pending ||
    pending.tool_name !== 'place_confirmed_order'
  ) {
    return null;
  }

  const args = pending.arguments ?? {};
  const items = Array.isArray(args.items) ? (args.items as OrderLineItem[]) : [];
  const customerName =
    typeof args.customer_name === 'string' ? args.customer_name : 'Guest';
  const quoteId = typeof args.quote_id === 'string' ? args.quote_id : '—';
  const total = typeof args.total === 'number' ? args.total : undefined;
  const quoteSummary = extractQuoteFromTrace(agentState);

  return (
    <section className="rounded-2xl border border-amber-300 bg-amber-50/70 p-5 shadow-sm">
      {/* Header with Pulsing Status Dot */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-3 w-3 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-amber-600" />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-[#1E1B18]">
              HITL Approval Checkpoint
            </h3>
            <p className="text-xs text-amber-900/80">
              Paused before{' '}
              <code className="rounded bg-amber-100/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                place_confirmed_order
              </code>
            </p>
          </div>
        </div>

        <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-900">
          {quoteId}
        </span>
      </div>

      {/* Structured Receipt Breakdown */}
      <div className="mb-4 rounded-xl border border-[#E8E1D9] bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between border-b border-[#E8E1D9] pb-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E1B18]">
            <User className="h-3.5 w-3.5 text-[#5C5248]" />
            {customerName}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#5C5248]">
            <Receipt className="h-3.5 w-3.5" />
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5C5248]">
          Items
        </div>
        <ul className="space-y-2">
          {items.map((item, idx) => (
            <li
              key={`${item.item_name}-${idx}`}
              className="rounded-lg border border-[#E8E1D9]/70 bg-[#FAF8F5] px-3 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2 font-semibold text-[#1E1B18]">
                <span>
                  <span className="font-mono">{item.quantity}×</span>{' '}
                  {item.item_name}
                </span>
                {item.base && (
                  <span className="rounded-full border border-[#E8E1D9] bg-white px-2 py-0.5 text-[10px] font-medium text-[#5C5248]">
                    {item.base}
                  </span>
                )}
              </div>
              {item.toppings && item.toppings.length > 0 && (
                <div className="mt-1 text-[11px] text-[#5C5248]">
                  Toppings: {item.toppings.join(', ')}
                </div>
              )}
            </li>
          ))}
        </ul>

        {/* Subtotal, 10% Discount Badge, Total */}
        <div className="mt-3.5 space-y-1.5 border-t border-dashed border-[#E8E1D9] pt-3 text-xs">
          {quoteSummary?.subtotal !== undefined && (
            <div className="flex items-center justify-between text-[#5C5248]">
              <span>Subtotal</span>
              <span className="font-mono">${quoteSummary.subtotal.toFixed(2)}</span>
            </div>
          )}

          {quoteSummary?.discount !== undefined && quoteSummary.discount > 0 && (
            <div className="flex items-center justify-between text-emerald-700">
              <span className="inline-flex items-center gap-1.5">
                <span>Discount</span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  10% Discount
                </span>
              </span>
              <span className="font-mono font-semibold">
                -${quoteSummary.discount.toFixed(2)}
              </span>
            </div>
          )}

          {total !== undefined && (
            <div className="flex items-center justify-between border-t border-[#E8E1D9] pt-2 text-sm font-bold text-[#1E1B18]">
              <span>Total</span>
              <span className="font-mono text-base">${total.toFixed(2)} USD</span>
            </div>
          )}
        </div>
      </div>

      {/* Reviewer Note & Approve / Reject Actions */}
      <div className="space-y-3">
        <div>
          <label
            htmlFor="reviewer-note"
            className="mb-1 block text-xs font-semibold text-[#1E1B18]"
          >
            Reviewer Note
          </label>
          <input
            id="reviewer-note"
            type="text"
            value={reviewerNote}
            onChange={(e) => setReviewerNote(e.target.value)}
            placeholder="e.g., Quote and customer confirmed."
            className="w-full rounded-xl border border-[#E8E1D9] bg-white px-3.5 py-2 text-xs text-[#1E1B18] outline-none transition placeholder:text-[#5C5248]/50 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
          />
        </div>

        {!hasToken && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
            <span>
              Provide <code className="font-mono font-semibold">X-Reviewer-Token</code> in
              the header to approve.
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isSubmitting || !hasToken}
            onClick={() => onApprove(reviewerNote.trim())}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-600/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Approve Order
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onReject(reviewerNote.trim())}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 shadow-sm transition hover:bg-rose-100 focus:outline-none focus:ring-4 focus:ring-rose-500/15 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            Reject
          </button>
        </div>
      </div>
    </section>
  );
}
