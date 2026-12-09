import { FunctionDeclaration } from '@google/genai';
import { ToolExecutionResult, ToolExecutor } from '../types.ts';
import { runStockTool, stockToolDeclaration } from './stockTool.ts';

export const AI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  stockToolDeclaration,
];

const TOOL_REGISTRY: Record<string, ToolExecutor> = {
  get_inventory_stocks: runStockTool,
};

export async function executeAiTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolExecutionResult> {
  const handler = TOOL_REGISTRY[name];
  if (!handler) {
    return {
      matchedCount: 0,
      preview: null,
      output: { error: `Unknown tool: ${name}` },
    };
  }
  return await handler(args);
}
