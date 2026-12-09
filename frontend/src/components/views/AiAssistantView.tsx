import React from 'react';
import { Bot } from 'lucide-react';

export const AiAssistantView: React.FC = () => {
  return (
    <div className="flex min-h-[420px] items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[440px] rounded-[24px] border border-slate-200/80 bg-[#FAFBFD] p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5879FA] to-[#7A98FF] text-white shadow-[0_10px_24px_rgba(88,121,250,0.28)]">
          <Bot className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-[18px] font-bold text-[#1D1F28]">
          AI Assistance
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
          Dedicated route is set up and ready for AI integration.
        </p>
      </div>
    </div>
  );
};
