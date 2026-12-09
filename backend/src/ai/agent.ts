import { Content, GoogleGenAI } from '@google/genai';
import { ServiceError } from '../services/supermarketService.ts';
import { retrieveRelevantFragments } from './fragmentation/chunkRetriever.ts';
import { AI_TOOL_DECLARATIONS, executeAiTool } from './tools/index.ts';
import {
  AiFragmentSummary,
  AiStockChatResult,
  AiToolTrace,
} from './types.ts';

const FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
];

function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|404|NOT_FOUND|overloaded|high demand/i.test(
    msg
  );
}

function buildSystemInstruction(fragmentText: string): string {
  return [
    'You are Fresh Mart Supermarket AI Assistant.',
    'Always call the `get_inventory_stocks` tool before answering questions about store products, stock quantities, prices, low stock, or expiry dates.',
    'Never invent quantities or prices. Format currency in ₹ and keep replies concise, clear, and easy to read.',
    '',
    'Relevant Store Context Fragments:',
    fragmentText,
  ].join('\n');
}

async function runAgentLoop(
  ai: GoogleGenAI,
  model: string,
  message: string,
  systemInstruction: string,
  fragmentsUsed: AiFragmentSummary[]
): Promise<AiStockChatResult> {
  const contents: Content[] = [
    {
      role: 'user',
      parts: [{ text: message }],
    },
  ];
  const toolTrace: AiToolTrace[] = [];

  for (let step = 0; step < 3; step++) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
      },
    });

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      return {
        reply:
          response.text?.trim() ||
          'I checked your store data, but no text response was returned.',
        model,
        fragmentsUsed,
        toolTrace,
      };
    }

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts: NonNullable<Content['parts']> = [];
    for (const call of functionCalls) {
      const toolName = call.name || 'unknown';
      const callArgs = (call.args || {}) as Record<string, unknown>;
      const result = await executeAiTool(toolName, callArgs);

      toolTrace.push({
        toolName,
        args: callArgs,
        matchedCount: result.matchedCount,
        preview: result.preview,
      });

      responseParts.push({
        functionResponse: {
          id: call.id,
          name: toolName,
          response: { output: result.output },
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  return {
    reply:
      'Reached tool call limit while reading store stocks. Please try a simpler question.',
    model,
    fragmentsUsed,
    toolTrace,
  };
}

export async function askStockAssistant(
  message: string
): Promise<AiStockChatResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ServiceError(
      'GEMINI_API_KEY is missing in backend/.env. Add your free Gemini key and restart the backend.',
      503
    );
  }

  const matchedFragments = retrieveRelevantFragments(message, 2);
  const fragmentsUsed: AiFragmentSummary[] = matchedFragments.map((f) => ({
    id: f.id,
    title: f.title,
  }));
  const fragmentText = matchedFragments
    .map((f) => `- [${f.title}]: ${f.content}`)
    .join('\n');
  const systemInstruction = buildSystemInstruction(fragmentText);

  const preferred = process.env.GEMINI_MODEL?.trim();
  const candidates = Array.from(
    new Set([preferred, ...FALLBACK_MODELS].filter((m): m is string => Boolean(m)))
  );
  const ai = new GoogleGenAI({ apiKey });

  let lastError: unknown;
  for (const model of candidates) {
    try {
      return await runAgentLoop(
        ai,
        model,
        message,
        systemInstruction,
        fragmentsUsed
      );
    } catch (err) {
      lastError = err;
      if (!isRetryableModelError(err)) {
        break;
      }
    }
  }

  const msg =
    lastError instanceof Error ? lastError.message : 'Gemini request failed.';
  throw new ServiceError(`AI service error: ${msg}`, 502);
}
