import { useEffect, useState } from 'react';
import {
  getOrderThread,
  resumeOrderAgent,
  runOrderAgent,
} from './api/client';
import {
  mockGetOrderThread,
  mockResumeOrderAgent,
  mockRunOrderAgent,
} from './api/mockEngine';
import { ApprovalCard } from './components/ApprovalCard';
import { OrderComposer } from './components/OrderComposer';
import { TopBar } from './components/TopBar';
import { TraceTimeline } from './components/TraceTimeline';
import { ORDER_PRESETS, type AgentState } from './types/agent';

const TOKEN_STORAGE_KEY = 'flavyo_reviewer_token';
const DEFAULT_REVIEWER_TOKEN = 'replace-with-a-secret';

export default function App() {
  const [reviewerToken, setReviewerToken] = useState<string>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) ?? DEFAULT_REVIEWER_TOKEN;
    } catch {
      return DEFAULT_REVIEWER_TOKEN;
    }
  });
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [prompt, setPrompt] = useState<string>(ORDER_PRESETS[0].prompt);
  const [agentState, setAgentState] = useState<AgentState | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isResuming, setIsResuming] = useState<boolean>(false);
  const [isLoadingThread, setIsLoadingThread] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, reviewerToken);
    } catch {
      // Ignore storage errors
    }
  }, [reviewerToken]);

  const handleRunAgent = async () => {
    setIsRunning(true);
    setErrorBanner(null);
    try {
      const result = demoMode
        ? await mockRunOrderAgent(prompt)
        : await runOrderAgent(prompt);
      setAgentState(result);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to run order agent.',
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleResume = async (approved: boolean, note: string) => {
    if (!agentState) return;
    setIsResuming(true);
    setErrorBanner(null);
    try {
      const payload = { approved, reviewer_note: note };
      const tokenToSend = approved ? reviewerToken : undefined;
      const result = demoMode
        ? await mockResumeOrderAgent(agentState.thread_id, payload, tokenToSend)
        : await resumeOrderAgent(agentState.thread_id, payload, tokenToSend);
      setAgentState(result);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to resume order thread.',
      );
    } finally {
      setIsResuming(false);
    }
  };

  const handleLookupThread = async (threadId: string) => {
    setIsLoadingThread(true);
    setErrorBanner(null);
    try {
      const result = demoMode
        ? await mockGetOrderThread(threadId)
        : await getOrderThread(threadId);
      setAgentState(result);
      if (result.request) {
        setPrompt(result.request);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : `Failed to load thread ${threadId}.`,
      );
    } finally {
      setIsLoadingThread(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream text-espresso">
      <TopBar
        reviewerToken={reviewerToken}
        onReviewerTokenChange={setReviewerToken}
        onLookupThread={handleLookupThread}
        isLoadingThread={isLoadingThread}
        demoMode={demoMode}
        onToggleDemoMode={setDemoMode}
      />

      <main className="mx-auto max-w-7xl p-6">
        {demoMode && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 shadow-sm">
            <span>
              <strong>Demo Mock Mode active:</strong> requests are simulated
              locally in your browser using Flavyo&apos;s menu &amp; 10%
              discount rules without calling{' '}
              <code className="font-mono">http://127.0.0.1:8000</code>.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Order & Review */}
          <div className="space-y-5 lg:col-span-5">
            <OrderComposer
              prompt={prompt}
              onPromptChange={setPrompt}
              onRunAgent={handleRunAgent}
              isRunning={isRunning}
            />

            {agentState && (
              <ApprovalCard
                agentState={agentState}
                hasToken={reviewerToken.trim().length > 0}
                isSubmitting={isResuming}
                onApprove={(note) => handleResume(true, note)}
                onReject={(note) => handleResume(false, note)}
              />
            )}
          </div>

          {/* Right Column: Live Trace */}
          <div className="lg:col-span-7">
            <TraceTimeline agentState={agentState} errorBanner={errorBanner} />
          </div>
        </div>
      </main>
    </div>
  );
}
