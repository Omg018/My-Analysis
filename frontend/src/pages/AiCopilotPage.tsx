import React from 'react';
import { GeminiCopilotPanel } from '../components/ai/GeminiCopilotPanel';

export function AiCopilotPage() {
  return (
    <div className="h-[calc(100vh-7.5rem)] min-h-[540px] rounded-2xl overflow-hidden border border-navy-700 shadow-2xl">
      <GeminiCopilotPanel />
    </div>
  );
}

