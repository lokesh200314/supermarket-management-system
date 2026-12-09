export interface AiToolTrace {
  toolName: string;
  args: Record<string, unknown>;
  matchedCount: number;
  preview: unknown;
}

export interface AiKnowledgeFragment {
  id: string;
  title: string;
  keywords: string[];
  content: string;
}

export interface AiFragmentSummary {
  id: string;
  title: string;
}

export interface AiStockChatResult {
  reply: string;
  model: string;
  fragmentsUsed: AiFragmentSummary[];
  toolTrace: AiToolTrace[];
}

export interface ToolExecutionResult {
  output: unknown;
  matchedCount: number;
  preview: unknown;
}

export type ToolExecutor = (
  args: Record<string, unknown>
) => Promise<ToolExecutionResult>;
