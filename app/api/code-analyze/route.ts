import { auth } from "@clerk/nextjs/server";
import { GoogleGenAI } from "@google/genai";

const MAX_CODE_LENGTH = 20_000;
const MAX_QUESTION_LENGTH = 20_000;
const DAILY_LIMIT = 20;

// shortcut: per-process counter; resets on deploy and is not shared between
// instances. Fine for a small app, replace with a shared store if it matters.
const dailyUsage = new Map<string, { day: string; count: number }>();

function overDailyLimit(userId: string) {
  const day = new Date().toISOString().slice(0, 10);
  const usage = dailyUsage.get(userId);

  if (!usage || usage.day !== day) {
    dailyUsage.set(userId, { day, count: 1 });
    return false;
  }

  if (usage.count >= DAILY_LIMIT) return true;

  usage.count += 1;
  return false;
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "AI is not configured" }), {
      status: 502,
    });
  }

  const body = await req.json().catch(() => null);
  const code = body?.code;
  const question = body?.question;

  if (typeof code !== "string" || typeof question !== "string" || !code.trim()) {
    return new Response(JSON.stringify({ error: "code and question are required" }), {
      status: 400,
    });
  }
  if (code.length > MAX_CODE_LENGTH || question.length > MAX_QUESTION_LENGTH) {
    return new Response(JSON.stringify({ error: "Input is too large" }), {
      status: 400,
    });
  }
  if (overDailyLimit(userId)) {
    return new Response(
      JSON.stringify({ error: "Daily analysis limit reached" }),
      { status: 429 },
    );
  }

  const prompt = `
You are a concise, strict code mentor. Analyze the submitted Code **only** in direct relation to the Question provided. 

Rules:
1. **No full solutions** or corrected snippets.
2. **Be brief**: Limit each section to 2-3 concise sentences.
3. **Format**: React-compatible Markdown. Backticks for identifiers only. LaTeX ($...$) for all math/complexity.
4. **Sections (Strict Order)**: 
   # Disclaimer
   # Time/Space Complexity
   # Analysis (Directly address if/how the code solves the Question)
   # Progress
   # Edge Case
   # Technical Feedback
   # Hint (One high-level tip only)

Context: 
Question: ${question}
Code: ${code}
`;

  const ai = new GoogleGenAI({ apiKey });

  try {
    const stream = await ai.models.generateContentStream({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        temperature: 0.2,
      },
    });

    const encoder = new TextEncoder();

    const readableStream = new ReadableStream({
      async start(controller) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const send = (event: string, data: any) => {
          controller.enqueue(encoder.encode(`event: ${event}\n`));
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(data)}\n\n`)
          );
        };

        try {
          send("start", { ok: true });

          for await (const chunk of stream) {
            const text = chunk.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
            if (text) send("token", { text });
          }

          send("done", { ok: true });
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } catch (err: any) {
          send("error", { message: err?.message ?? "Stream error" });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (error: any) {
    if (error.status === 429) {
      return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
      });
    }
    console.error("Error analyzing code:", error);
    return new Response(JSON.stringify({ error: "Failed to analyze code" }), {
      status: 500,
    });
  }
}
