export type AgentStatus =
  | 'running'
  | 'pending_approval'
  | 'completed'
  | 'rejected'
  | 'failed';

export type TraceKind = 'planner' | 'tool' | 'approval';

export interface OrderLineItem {
  item_name: string;
  quantity: number;
  toppings: string[];
  base?: string | null;
}

export interface PendingToolCall {
  tool_name: string;
  arguments: {
    items?: OrderLineItem[];
    customer_name?: string;
    quote_id?: string;
    total?: number;
    [key: string]: unknown;
  };
}

export interface TraceStep {
  step: number;
  kind: TraceKind;
  tool_name?: string | null;
  arguments: Record<string, unknown>;
  result?: unknown;
  status: string;
  message?: string | null;
  timestamp: string;
}

export interface AgentState {
  thread_id: string;
  request: string;
  status: AgentStatus;
  step_count: number;
  trace: TraceStep[];
  pending_tool?: PendingToolCall | null;
  pending_tool_call?: PendingToolCall | null;
  last_tool_call_key?: string | null;
  final_answer?: string | null;
  final_response?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderPreset {
  id: string;
  label: string;
  badge: string;
  prompt: string;
}

export const ORDER_PRESETS: OrderPreset[] = [
  {
    id: 'standard',
    label: 'Standard Scoop',
    badge: '~$6.50',
    prompt: 'Order one scoop of Madagascar Vanilla with Salted Caramel for Alex.',
  },
  {
    id: 'discount',
    label: '$25+ 10% Discount',
    badge: '10% Off',
    prompt:
      'Order three Belgian Waffles with Fresh Berries and Salted Caramel for Maya.',
  },
  {
    id: 'out-of-stock',
    label: 'Out-of-Stock Item',
    badge: 'Stock 0',
    prompt: 'Order two scoops of Pistachio with Toasted Almond for Sam.',
  },
  {
    id: 'stock-guard',
    label: 'Stock Guard',
    badge: 'Rule Check',
    prompt:
      'Order one scoop of Madagascar Vanilla with Citrus Curd and Chocolate Sauce for Priya.',
  },
];
