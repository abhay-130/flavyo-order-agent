import type { AgentState, OrderLineItem, TraceStep } from '../types/agent';
import { ApiError } from './client';

const MOCK_MENU: Record<
  string,
  { category: 'ice_cream' | 'waffle' | 'base' | 'topping'; priceCents: number; stock: number }
> = {
  'Madagascar Vanilla': { category: 'ice_cream', priceCents: 450, stock: 24 },
  'Dark Chocolate': { category: 'ice_cream', priceCents: 475, stock: 18 },
  'Strawberry Basil': { category: 'ice_cream', priceCents: 500, stock: 12 },
  Pistachio: { category: 'ice_cream', priceCents: 550, stock: 0 },
  'Belgian Waffle': { category: 'waffle', priceCents: 850, stock: 15 },
  'Waffle Cone': { category: 'base', priceCents: 100, stock: 30 },
  'Brioche Toast': { category: 'base', priceCents: 250, stock: 10 },
  'Salted Caramel': { category: 'topping', priceCents: 100, stock: 40 },
  'Toasted Almond': { category: 'topping', priceCents: 125, stock: 16 },
  'Chocolate Sauce': { category: 'topping', priceCents: 75, stock: 32 },
  'Fresh Berries': { category: 'topping', priceCents: 175, stock: 8 },
  'Citrus Curd': { category: 'topping', priceCents: 125, stock: 6 },
  'Raspberry Ripple': { category: 'ice_cream', priceCents: 500, stock: 0 },
};

const mockThreads = new Map<string, AgentState>();

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function nowIso(): string {
  return new Date().toISOString();
}

function makeThreadId(): string {
  return `demo-${Math.random().toString(16).slice(2, 10)}`;
}

function parsePromptForDemo(prompt: string): {
  customerName: string;
  item: OrderLineItem;
} {
  const lowered = prompt.toLowerCase();

  let customerName = 'Guest';
  const nameMatch = prompt.match(/\bfor\s+([A-Z][a-zA-Z]+)\b/);
  if (nameMatch) {
    customerName = nameMatch[1];
  }

  let quantity = 1;
  if (/\btwo\b|\b2\b/.test(lowered)) quantity = 2;
  if (/\bthree\b|\b3\b/.test(lowered)) quantity = 3;
  if (/\bfour\b|\b4\b/.test(lowered)) quantity = 4;

  let itemName = 'Madagascar Vanilla';
  for (const name of Object.keys(MOCK_MENU)) {
    const entry = MOCK_MENU[name];
    if (
      (entry.category === 'ice_cream' || entry.category === 'waffle') &&
      lowered.includes(name.toLowerCase())
    ) {
      itemName = name;
      break;
    }
  }

  const toppings: string[] = [];
  for (const name of Object.keys(MOCK_MENU)) {
    if (
      MOCK_MENU[name].category === 'topping' &&
      lowered.includes(name.toLowerCase())
    ) {
      toppings.push(name);
    }
  }

  let base: string | null = null;
  if (MOCK_MENU[itemName].category === 'ice_cream') {
    base = lowered.includes('brioche') ? 'Brioche Toast' : 'Waffle Cone';
  }

  return {
    customerName,
    item: {
      item_name: itemName,
      quantity,
      toppings: toppings.slice(0, 3),
      base,
    },
  };
}

function computeQuote(items: OrderLineItem[]) {
  let subtotalCents = 0;
  for (const line of items) {
    const prod = MOCK_MENU[line.item_name];
    subtotalCents += prod.priceCents * line.quantity;
    if (line.base && MOCK_MENU[line.base]) {
      subtotalCents += MOCK_MENU[line.base].priceCents * line.quantity;
    }
    for (const t of line.toppings) {
      if (MOCK_MENU[t]) {
        subtotalCents += MOCK_MENU[t].priceCents * line.quantity;
      }
    }
  }
  const discountCents = subtotalCents >= 2500 ? Math.floor(subtotalCents / 10) : 0;
  const totalCents = subtotalCents - discountCents;
  return {
    subtotal: Number((subtotalCents / 100).toFixed(2)),
    discount: Number((discountCents / 100).toFixed(2)),
    total: Number((totalCents / 100).toFixed(2)),
    discount_reason: discountCents > 0 ? '10% artisan-order discount' : null,
  };
}

export async function mockRunOrderAgent(request: string): Promise<AgentState> {
  await delay(320);
  const trimmed = request.trim();
  if (!trimmed) {
    throw new ApiError(422, 'Order request cannot be empty.');
  }

  const threadId = makeThreadId();
  const { customerName, item } = parsePromptForDemo(trimmed);
  const menuEntry = MOCK_MENU[item.item_name];
  const created = nowIso();

  // Out-of-stock flow
  if (menuEntry.stock <= 0) {
    const alternatives = Object.entries(MOCK_MENU)
      .filter(([, v]) => v.category === menuEntry.category && v.stock > 0)
      .map(([k]) => k);

    const trace: TraceStep[] = [
      {
        step: 1,
        kind: 'planner',
        tool_name: 'check_menu_inventory',
        arguments: { item_name: item.item_name },
        status: 'selected_tool',
        message: `Checking stock for ${item.item_name} before quoting.`,
        timestamp: created,
      },
      {
        step: 1,
        kind: 'tool',
        tool_name: 'check_menu_inventory',
        arguments: { item_name: item.item_name },
        result: {
          ok: false,
          error: `'${item.item_name}' is currently out of stock.`,
          action: 'Choose an available alternative.',
          available_items: alternatives,
        },
        status: 'error',
        message: `${item.item_name} is out of stock.`,
        timestamp: nowIso(),
      },
      {
        step: 2,
        kind: 'planner',
        arguments: {},
        status: 'final_answer',
        message: 'Informed customer that the requested item is out of stock.',
        timestamp: nowIso(),
      },
    ];

    const state: AgentState = {
      thread_id: threadId,
      request: trimmed,
      status: 'completed',
      step_count: 2,
      trace,
      pending_tool: null,
      final_answer: `Sorry ${customerName}, ${item.item_name} is currently out of stock. Available alternatives in that category: ${alternatives.join(', ')}.`,
      created_at: created,
      updated_at: nowIso(),
    };
    mockThreads.set(threadId, state);
    return state;
  }

  // Normal / Discount flow pausing at approval checkpoint
  const quote = computeQuote([item]);
  const quoteId = `q_${Math.random().toString(16).slice(2, 12)}`;
  const quoteResult = {
    ok: true,
    quote_id: quoteId,
    items: [item],
    ...quote,
    currency: 'USD',
  };

  const pendingArgs = {
    items: [item],
    customer_name: customerName,
    quote_id: quoteId,
    total: quote.total,
  };

  const trace: TraceStep[] = [
    {
      step: 1,
      kind: 'planner',
      tool_name: 'check_menu_inventory',
      arguments: { item_name: item.item_name },
      status: 'selected_tool',
      message: `Verifying availability for ${item.item_name}.`,
      timestamp: created,
    },
    {
      step: 1,
      kind: 'tool',
      tool_name: 'check_menu_inventory',
      arguments: { item_name: item.item_name },
      result: {
        ok: true,
        item: item.item_name,
        category: menuEntry.category,
        price_cents: menuEntry.priceCents,
        stock: menuEntry.stock,
      },
      status: 'ok',
      message: `${item.item_name} is in stock (${menuEntry.stock} available).`,
      timestamp: nowIso(),
    },
    {
      step: 2,
      kind: 'planner',
      tool_name: 'calculate_order_quote',
      arguments: { items: [item] },
      status: 'selected_tool',
      message: 'Calculating validated order quote and discount eligibility.',
      timestamp: nowIso(),
    },
    {
      step: 2,
      kind: 'tool',
      tool_name: 'calculate_order_quote',
      arguments: { items: [item] },
      result: quoteResult,
      status: 'ok',
      message: quote.discount_reason
        ? `Quote $${quote.total.toFixed(2)} (${quote.discount_reason} applied).`
        : `Quote $${quote.total.toFixed(2)}.`,
      timestamp: nowIso(),
    },
    {
      step: 3,
      kind: 'planner',
      tool_name: 'place_confirmed_order',
      arguments: pendingArgs,
      status: 'selected_tool',
      message: 'Requesting human approval before placing the confirmed order.',
      timestamp: nowIso(),
    },
    {
      step: 3,
      kind: 'approval',
      tool_name: 'place_confirmed_order',
      arguments: pendingArgs,
      status: 'pending',
      message: 'Paused at human-approval checkpoint for place_confirmed_order.',
      timestamp: nowIso(),
    },
  ];

  const state: AgentState = {
    thread_id: threadId,
    request: trimmed,
    status: 'pending_approval',
    step_count: 3,
    trace,
    pending_tool: {
      tool_name: 'place_confirmed_order',
      arguments: pendingArgs,
    },
    final_answer: null,
    created_at: created,
    updated_at: nowIso(),
  };

  mockThreads.set(threadId, state);
  return state;
}

export async function mockResumeOrderAgent(
  threadId: string,
  payload: { approved: boolean; reviewer_note: string },
  reviewerToken?: string,
): Promise<AgentState> {
  await delay(280);
  const existing = mockThreads.get(threadId);
  if (!existing) {
    throw new ApiError(404, 'Thread not found');
  }
  if (existing.status !== 'pending_approval' || !existing.pending_tool) {
    throw new ApiError(409, 'Thread is not awaiting approval.');
  }

  if (payload.approved) {
    if (!reviewerToken || reviewerToken !== 'replace-with-a-secret') {
      throw new ApiError(403, 'A valid reviewer token is required.');
    }

    const args = existing.pending_tool.arguments;
    const orderId = `FLV-${Math.random().toString(16).slice(2, 12).toUpperCase()}`;
    const orderResult = {
      ok: true,
      order_id: orderId,
      customer_name: args.customer_name,
      quote_id: args.quote_id,
      total: args.total,
      status: 'accepted',
      message: 'Order accepted by the local demo adapter; no payment was charged.',
    };

    const nextTrace: TraceStep[] = [
      ...existing.trace,
      {
        step: 3,
        kind: 'approval',
        tool_name: 'place_confirmed_order',
        arguments: args,
        result: { approved: true, reviewer_note: payload.reviewer_note },
        status: 'approved',
        message: payload.reviewer_note || 'Approved by reviewer.',
        timestamp: nowIso(),
      },
      {
        step: 4,
        kind: 'tool',
        tool_name: 'place_confirmed_order',
        arguments: args,
        result: orderResult,
        status: 'ok',
        message: `Order ${orderId} accepted.`,
        timestamp: nowIso(),
      },
      {
        step: 4,
        kind: 'planner',
        arguments: {},
        status: 'final_answer',
        message: 'Order confirmed and summary returned to user.',
        timestamp: nowIso(),
      },
    ];

    const updated: AgentState = {
      ...existing,
      status: 'completed',
      step_count: 4,
      pending_tool: null,
      trace: nextTrace,
      final_answer: `Order ${orderId} for ${args.customer_name} is confirmed ($${Number(args.total).toFixed(2)}). ${payload.reviewer_note ? `Note: ${payload.reviewer_note}` : ''}`.trim(),
      updated_at: nowIso(),
    };
    mockThreads.set(threadId, updated);
    return updated;
  }

  const nextTrace: TraceStep[] = [
    ...existing.trace,
    {
      step: 3,
      kind: 'approval',
      tool_name: 'place_confirmed_order',
      arguments: existing.pending_tool.arguments,
      result: { approved: false, reviewer_note: payload.reviewer_note },
      status: 'rejected',
      message: payload.reviewer_note || 'Rejected by reviewer.',
      timestamp: nowIso(),
    },
  ];

  const updated: AgentState = {
    ...existing,
    status: 'rejected',
    pending_tool: null,
    trace: nextTrace,
    final_answer: `Order placement was rejected by reviewer.${payload.reviewer_note ? ` Reason: ${payload.reviewer_note}` : ''}`,
    updated_at: nowIso(),
  };
  mockThreads.set(threadId, updated);
  return updated;
}

export async function mockGetOrderThread(threadId: string): Promise<AgentState> {
  await delay(180);
  const existing = mockThreads.get(threadId);
  if (!existing) {
    throw new ApiError(404, 'Thread not found');
  }
  return existing;
}
