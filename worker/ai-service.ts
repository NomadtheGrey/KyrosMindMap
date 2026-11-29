import type { AiSuggestRequest, AiSuggestion } from "../shared/schema";
import { getModelRotationOrder } from "./model-catalog";

interface GroqMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface GroqResponse {
  choices: Array<{
    message: {
      content: string;
    };
  }>;
}

const API_TIMEOUT_MS = 30000;

function buildCreativePrompt(request: AiSuggestRequest): string {
  const { nodeText, mindmapTitle, mindmapDescription, allNodes, connectedNodes, suggestionCount = 5 } = request;

  let context = "";

  if (mindmapTitle) {
    context += `Mind Map Title: "${mindmapTitle}"\n`;
  }

  if (mindmapDescription) {
    context += `Purpose/Description: ${mindmapDescription}\n`;
  }

  if (allNodes && allNodes.length > 0) {
    const otherNodes = allNodes.filter(n => n.id !== request.nodeId).map(n => n.text);
    if (otherNodes.length > 0) {
      context += `\nExisting ideas in this mind map:\n${otherNodes.slice(0, 15).map(t => `- ${t}`).join("\n")}\n`;
    }
  }

  if (connectedNodes && connectedNodes.length > 0) {
    const parents = connectedNodes.filter(n => n.relationship === "parent");
    const children = connectedNodes.filter(n => n.relationship === "child");

    if (parents.length > 0) {
      context += `\nParent concepts: ${parents.map(n => n.text).join(", ")}\n`;
    }
    if (children.length > 0) {
      context += `\nExisting child concepts: ${children.map(n => n.text).join(", ")}\n`;
    }
  }

  return `You are a creative brainstorming assistant helping expand a mind map. Your goal is to suggest fresh, relevant, and inspiring ideas that spark creativity and lateral thinking.

${context}
The user is currently focused on this concept: "${nodeText}"

Generate exactly ${suggestionCount} creative and relevant ideas that branch from "${nodeText}". 

Guidelines:
- Each idea should be directly related to "${nodeText}" and fit the overall context
- Be creative and think laterally - suggest unexpected but relevant connections
- If the concept includes style notes (like "Unhinged: 3" or "Voice: Poet"), they describe HOW to write every idea — blend them all into each idea. Do not write one idea per note, and do not repeat the notes' wording. If a note says "Questions: Yes", phrase every idea as a question.
- Ideas should be concise (2-6 words each)
- Avoid generic suggestions like "Next steps" or "Key benefits" - be specific to the topic
- Don't repeat ideas that already exist in the mind map
- Consider the overall theme and purpose when suggesting

Respond with a JSON array of objects, each with "text" (the idea) and optionally "reasoning" (brief explanation). Example:
[{"text": "Character backstory generator", "reasoning": "Helps develop deeper character narratives"},{"text": "Random encounter tables"}]

Only output valid JSON, no other text.`;
}

async function callGroq(
  apiKey: string,
  model: string,
  messages: GroqMessage[]
): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.8,
        max_tokens: 1024,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Groq API error:", response.status, errorText.substring(0, 200));
      
      if (response.status === 524) {
        throw new Error("AI request timed out. Please try again or select a faster model.");
      }
      if (response.status === 429) {
        const error = new Error("AI rate limit reached. Please wait a moment and try again.");
        (error as any).code = "RATE_LIMITED";
        throw error;
      }
      if (response.status === 401) {
        throw new Error("AI authentication failed. Please contact the administrator.");
      }
      
      throw new Error(`AI service error (${response.status}). Please try again.`);
    }

    const data = await response.json() as GroqResponse;
    return data.choices[0]?.message?.content || "";
  } catch (error: any) {
    clearTimeout(timeoutId);
    
    if (error.name === "AbortError") {
      throw new Error("AI request timed out. Please try again or select a faster model.");
    }
    
    throw error;
  }
}

function parseAiResponse(content: string): AiSuggestion[] {
  try {
    const jsonMatch = content.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.error("No JSON array found in response:", content);
      return [];
    }

    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.map((item: any) => ({
      text: String(item.text || item),
      reasoning: item.reasoning ? String(item.reasoning) : undefined,
    })).filter((s: AiSuggestion) => s.text && s.text.length > 0);
  } catch (e) {
    console.error("Failed to parse AI response:", e, content);
    return [];
  }
}

function isRateLimitError(error: any): boolean {
  return error?.code === "RATE_LIMITED";
}

export async function generateAiSuggestions(
  request: AiSuggestRequest,
  groqApiKey: string | undefined,
): Promise<{ suggestions: AiSuggestion[]; model: string }> {
  if (!groqApiKey) {
    throw new Error("AI suggestions are not configured. Please contact the administrator.");
  }

  const modelIds = await getModelRotationOrder(request.provider, groqApiKey);

  const prompt = buildCreativePrompt(request);
  const messages: GroqMessage[] = [
    { role: "user", content: prompt },
  ];

  for (const modelId of modelIds) {
    try {
      const response = await callGroq(groqApiKey, modelId, messages);
      const suggestions = parseAiResponse(response);

      if (suggestions.length === 0) {
        throw new Error("AI returned no valid suggestions. Please try again.");
      }

      return { suggestions, model: modelId };
    } catch (error: any) {
      // Only a rate limit spills to the next model: the limit is per model,
      // so another model still has room. Anything else (bad key, timeout,
      // unparseable reply) is not fixed by switching models.
      if (isRateLimitError(error)) {
        console.warn(`Model ${modelId} rate-limited, trying next model`);
        continue;
      }
      console.error("AI API call failed:", error);
      throw error;
    }
  }

  throw new Error("All AI models are at their daily limit right now. Please try again later.");
}
