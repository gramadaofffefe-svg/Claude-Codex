// providers.js — uma interface comum para vários provedores de IA.
// Cada provedor normaliza request/response pro mesmo formato:
//   send({apiKey, model, systemPrompt, messages, tools}) -> { text, toolCalls: [{id,name,args}] }
// messages: [{role: 'user'|'assistant'|'tool', content, toolResult?}]

function toGeminiTools(tools) {
  if (!tools || !tools.length) return undefined;
  return [{
    functionDeclarations: tools.map(t => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters || { type: 'object', properties: {} },
    })),
  }];
}

async function callGemini({ apiKey, model, systemPrompt, messages, tools }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const contents = messages
    .filter(m => m.role !== 'system')
    .map(m => {
      if (m.role === 'tool') {
        return { role: 'function', parts: [{ functionResponse: { name: m.toolName, response: { result: m.content } } }] };
      }
      return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] };
    });

  const body = {
    contents,
    systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
    tools: toGeminiTools(tools),
  };

  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Gemini API: ${res.status} ${await res.text()}`);
  const data = await res.json();
  const parts = data.candidates?.[0]?.content?.parts || [];
  const text = parts.filter(p => p.text).map(p => p.text).join('\n');
  const toolCalls = parts
    .filter(p => p.functionCall)
    .map((p, i) => ({ id: `${Date.now()}-${i}`, name: p.functionCall.name, args: p.functionCall.args || {} }));
  return { text, toolCalls };
}

function toOpenAiTools(tools) {
  if (!tools || !tools.length) return undefined;
  return tools.map(t => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters || { type: 'object', properties: {} } },
  }));
}

async function callOpenAiCompatible({ baseUrl, apiKey, model, systemPrompt, messages, tools }) {
  const oaMessages = [];
  if (systemPrompt) oaMessages.push({ role: 'system', content: systemPrompt });
  for (const m of messages) {
    if (m.role === 'tool') {
      oaMessages.push({ role: 'tool', tool_call_id: m.toolCallId, content: String(m.content) });
    } else {
      oaMessages.push({ role: m.role, content: m.content });
    }
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages: oaMessages, tools: toOpenAiTools(tools) }),
  });
  if (!res.ok) throw new Error(`API (${baseUrl}): ${res.status} ${await res.text()}`);
  const data = await res.json();
  const choice = data.choices?.[0]?.message || {};
  const toolCalls = (choice.tool_calls || []).map(tc => ({
    id: tc.id,
    name: tc.function.name,
    args: JSON.parse(tc.function.arguments || '{}'),
  }));
  return { text: choice.content || '', toolCalls };
}

async function callAnthropic({ apiKey, model, systemPrompt, messages, tools }) {
  const anthMessages = messages
    .filter(m => m.role !== 'system')
    .map(m => {
      if (m.role === 'tool') {
        return { role: 'user', content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: String(m.content) }] };
      }
      return { role: m.role, content: m.content };
    });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: systemPrompt,
      messages: anthMessages,
      tools: tools?.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters })),
    }),
  });
  if (!res.ok) throw new Error(`Anthropic API: ${res.status} ${await res.text()}`);
  const data = await res.json();
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  const toolCalls = (data.content || [])
    .filter(b => b.type === 'tool_use')
    .map(b => ({ id: b.id, name: b.name, args: b.input }));
  return { text, toolCalls };
}

export const Providers = {
  // provider: 'gemini' | 'openai' | 'anthropic' | 'custom'
  async send(provider, config, { systemPrompt, messages, tools }) {
    switch (provider) {
      case 'gemini':
        return callGemini({ apiKey: config.apiKey, model: config.model || 'gemini-2.0-flash', systemPrompt, messages, tools });
      case 'openai':
        return callOpenAiCompatible({ baseUrl: 'https://api.openai.com/v1', apiKey: config.apiKey, model: config.model || 'gpt-4o-mini', systemPrompt, messages, tools });
      case 'anthropic':
        return callAnthropic({ apiKey: config.apiKey, model: config.model || 'claude-sonnet-4-6', systemPrompt, messages, tools });
      case 'custom':
        // Qualquer endpoint compatível com a API da OpenAI: OpenRouter, Groq, Ollama, LM Studio etc.
        return callOpenAiCompatible({ baseUrl: config.baseUrl, apiKey: config.apiKey || '', model: config.model, systemPrompt, messages, tools });
      default:
        throw new Error(`Provedor desconhecido: ${provider}`);
    }
  },

  list() {
    return [
      { id: 'gemini', label: 'Google Gemini', needsBaseUrl: false },
      { id: 'openai', label: 'OpenAI', needsBaseUrl: false },
      { id: 'anthropic', label: 'Anthropic (Claude)', needsBaseUrl: false },
      { id: 'custom', label: 'Endpoint personalizado (compatível OpenAI)', needsBaseUrl: true },
    ];
  },
};
