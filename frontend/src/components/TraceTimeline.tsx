import { useState } from 'react';
import {
  AlertCircle,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  PackageSearch,
  ShoppingBag,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { AgentState, TraceStep } from '../types/agent';
import { StatusBadge } from './StatusBadge';

interface TraceTimelineProps {
  agentState: AgentState | null;
  errorBanner: string | null;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function isStepError(step: TraceStep): boolean {
  if (
    step.status === 'error' ||
    step.status === 'validation_error' ||
    step.status === 'failed' ||
    step.status === 'rejected'
  ) {
    return true;
  }
  if (step.result && typeof step.result === 'object') {
    const res = step.result as Record<string, unknown>;
    if (res.ok === false) return true;
  }
  return false;
}

function getStepVisuals(step: TraceStep) {
  const errored = isStepError(step);

  if (step.kind === 'approval') {
    if (step.status === 'approved') {
      return {
        nodeClasses: 'bg-emerald-50 text-emerald-700 border-emerald-300',
        cardClasses: 'border-emerald-200 bg-emerald-50/35',
        pillClasses: 'bg-emerald-100 text-emerald-800',
        Icon: UserCheck,
        label: 'Reviewer Approved',
      };
    }
    if (step.status === 'rejected') {
      return {
        nodeClasses: 'bg-rose-50 text-rose-700 border-rose-300',
        cardClasses: 'border-rose-200 bg-rose-50/40',
        pillClasses: 'bg-rose-100 text-rose-800',
        Icon: XCircle,
        label: 'Reviewer Rejected',
      };
    }
    return {
      nodeClasses: 'bg-amber-50 text-amber-700 border-amber-300',
      cardClasses: 'border-amber-200 bg-amber-50/40',
      pillClasses: 'bg-amber-100 text-amber-800',
      Icon: Clock,
      label: 'Approval Checkpoint',
    };
  }

  if (step.kind === 'planner') {
    return {
      nodeClasses: errored
        ? 'bg-rose-50 text-rose-700 border-rose-300'
        : 'bg-[#FAF8F5] text-[#1E1B18] border-[#E8E1D9]',
      cardClasses: errored
        ? 'border-rose-200 bg-rose-50/35'
        : 'border-[#E8E1D9] bg-[#FAF8F5]/60',
      pillClasses: errored
        ? 'bg-rose-100 text-rose-800'
        : 'bg-[#EFE9E0] text-[#5C5248]',
      Icon: Bot,
      label: step.tool_name ? 'Planner → Tool' : 'Planner Decision',
    };
  }

  let ToolIcon = Wrench;
  if (step.tool_name === 'check_menu_inventory') ToolIcon = PackageSearch;
  if (step.tool_name === 'calculate_order_quote') ToolIcon = Calculator;
  if (step.tool_name === 'place_confirmed_order') ToolIcon = ShoppingBag;

  return {
    nodeClasses: errored
      ? 'bg-rose-50 text-rose-700 border-rose-300'
      : 'bg-emerald-50 text-emerald-700 border-emerald-300',
    cardClasses: errored
      ? 'border-rose-200 bg-rose-50/35'
      : 'border-[#E8E1D9] bg-white',
    pillClasses: errored
      ? 'bg-rose-100 text-rose-800'
      : 'bg-emerald-50 text-emerald-800',
    Icon: errored ? AlertCircle : ToolIcon,
    label: step.tool_name ?? 'Tool Call',
  };
}

function TraceStepItem({ step }: { step: TraceStep }) {
  const { nodeClasses, cardClasses, pillClasses, Icon, label } =
    getStepVisuals(step);

  const hasArgs = step.arguments && Object.keys(step.arguments).length > 0;
  const hasResult = step.result !== null && step.result !== undefined;
  const hasJsonDetails = hasArgs || hasResult;

  return (
    <div className="relative pl-7 pb-5 last:pb-0">
      {/* Node icon sitting on the border-l-2 rail */}
      <div
        className={`absolute -left-[15px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full border shadow-sm ${nodeClasses}`}
      >
        <Icon className="h-3.5 w-3.5" />
      </div>

      {/* Step Card */}
      <div className={`rounded-xl border p-3.5 shadow-sm ${cardClasses}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Step Number Badge */}
            <span className="inline-flex h-5 items-center rounded-md bg-[#1E1B18] px-1.5 font-mono text-[10px] font-semibold text-[#FAF8F5]">
              #{step.step}
            </span>

            {/* Tool / Kind Pill */}
            <span className="inline-flex items-center rounded-full border border-[#E8E1D9] bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1E1B18]">
              {step.tool_name ?? label}
            </span>

            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${pillClasses}`}
            >
              {step.status}
            </span>
          </div>

          <span className="font-mono text-[11px] text-[#5C5248]">
            {formatTime(step.timestamp)}
          </span>
        </div>

        {step.message && (
          <p className="mt-2 text-xs leading-relaxed text-[#1E1B18]/90">
            {step.message}
          </p>
        )}

        {hasJsonDetails && (
          <details className="group mt-2.5 rounded-lg border border-[#E8E1D9] bg-[#FAF8F5]/80">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#5C5248] select-none hover:text-[#1E1B18]">
              <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
              <span>JSON Payload &amp; Result</span>
            </summary>
            <div className="space-y-2 border-t border-[#E8E1D9] p-2.5">
              {hasArgs && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5C5248]">
                    Arguments
                  </div>
                  <pre className="max-h-48 overflow-auto rounded-lg border border-[#E8E1D9] bg-white p-2.5 font-mono text-[11px] leading-relaxed text-[#1E1B18]">
                    {JSON.stringify(step.arguments, null, 2)}
                  </pre>
                </div>
              )}
              {hasResult && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5C5248]">
                    Result
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-lg border border-[#E8E1D9] bg-white p-2.5 font-mono text-[11px] leading-relaxed text-[#1E1B18]">
                    {JSON.stringify(step.result, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

export function TraceTimeline({ agentState, errorBanner }: TraceTimelineProps) {
  const [copied, setCopied] = useState(false);

  const finalMessage =
    agentState?.final_answer ?? agentState?.final_response ?? null;

  const handleCopyThreadId = async () => {
    if (!agentState?.thread_id) return;
    try {
      await navigator.clipboard.writeText(agentState.thread_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="flex h-full flex-col rounded-2xl border border-[#E8E1D9] bg-white p-5 shadow-sm">
      {/* Header Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E1D9] pb-3.5">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#1E1B18]">
            Trace Inspector
          </h2>
          {agentState ? (
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyThreadId}
                title="Copy thread_id"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E8E1D9] bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-xs font-medium text-[#1E1B18] transition hover:border-[#C87D32]/60 hover:bg-amber-50/40"
              >
                <span>{agentState.thread_id}</span>
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-[#5C5248]" />
                )}
              </button>
              <span className="font-mono text-[11px] text-[#5C5248]">
                {agentState.trace.length} events
              </span>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-[#5C5248]">
              Run an order or load a thread_id to inspect planner &amp; tool
              steps.
            </p>
          )}
        </div>

        {agentState && <StatusBadge status={agentState.status} />}
      </div>

      {/* API / Network Error Banner */}
      {errorBanner && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <div className="font-semibold">Request Error</div>
            <p className="mt-0.5 leading-relaxed">{errorBanner}</p>
          </div>
        </div>
      )}

      {/* Prominent Outcome Summary Banner */}
      {agentState && finalMessage && (
        <div
          className={`mb-5 flex items-start gap-2.5 rounded-xl border p-4 text-xs leading-relaxed shadow-sm ${
            agentState.status === 'completed'
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
              : 'border-rose-200 bg-rose-50/80 text-rose-900'
          }`}
        >
          {agentState.status === 'completed' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          )}
          <div>
            <div className="font-semibold">
              {agentState.status === 'completed'
                ? 'Order Outcome'
                : agentState.status === 'rejected'
                  ? 'Order Rejected'
                  : 'Execution Failed'}
            </div>
            <p className="mt-0.5">{finalMessage}</p>
          </div>
        </div>
      )}

      {/* Vertical Timeline with border-l-2 Rail */}
      {!agentState ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#E8E1D9] bg-[#FAF8F5]/60 px-6 py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E8E1D9] bg-white text-[#C87D32] shadow-sm">
            <Bot className="h-6 w-6" />
          </div>
          <h3 className="font-display text-base font-semibold text-[#1E1B18]">
            Ready to Trace
          </h3>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#5C5248]">
            Select a preset or compose an order on the left, then click{' '}
            <strong className="text-[#1E1B18]">Run Order Agent</strong> to
            inspect inventory checks, quotes, and approval checkpoints.
          </p>
        </div>
      ) : (
        <div className="flex-1 pl-3.5 pt-1">
          {agentState.trace.length === 0 ? (
            <p className="text-xs text-[#5C5248]">No trace steps recorded yet.</p>
          ) : (
            <div className="border-l-2 border-[#E8E1D9]">
              {agentState.trace.map((step, index) => (
                <TraceStepItem
                  key={`${step.step}-${step.kind}-${index}`}
                  step={step}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
