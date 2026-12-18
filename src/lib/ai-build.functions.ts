import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_FLOORS, MAX_H, MAX_ROOMS, MAX_W, ROOM_KINDS, cleanProgram, type Program } from "./program";
import { ROOFS } from "./settings";

const num = { type: "number" } as const;
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["floors", "roof", "note"],
  properties: {
    floors: { type: "array", items: { type: "object", additionalProperties: false, required: ["rooms"], properties: {
      rooms: { type: "array", items: { type: "object", additionalProperties: false, required: ["k", "x", "y", "w", "h"], properties: { k: { type: "string", enum: [...ROOM_KINDS] }, x: num, y: num, w: num, h: num } } },
    } } },
    roof: { type: "string", enum: Object.keys(ROOFS) },
    note: { type: "string" },
  },
};

// Kept short on purpose: the model only lists rooms as rectangles. Walls, doors, windows, stairs and furniture are drawn by the app, so answers stay small.
const PROMPT = `You plan houses. Answer with rooms as rectangles on a metre grid: x to the right, y down, origin at the top-left corner, every number a multiple of 0.5.
Rooms on a floor tile together with no overlaps and no gaps between neighbours; neighbours share whole edges. The whole house fits in ${MAX_W} x ${MAX_H} m. At most ${MAX_ROOMS} rooms a floor and ${MAX_FLOORS} floors.
k is one of: living, bedroom, kitchen, dining, bathroom, garage, study, hall (corridors, lobbies and any other room).
Usual sizes: living 4x5 or more, bedroom 3.5x3.5 or more, kitchen 3x3 or more, bathroom 2x2.5, garage 3.5x6. Put living rooms and garages on an outside edge, bathrooms next to bedrooms.
floors[0] is the ground floor; higher floors stay inside its outline.
Never describe doors, windows, stairs or furniture: they are added automatically.
roof: flat, terrace (open roof terrace), gable (sloped), hip, or hut (thatched). Use what the request implies, otherwise keep the current roof or flat.
When a current plan is given, apply the requested change and return the whole plan, copying every unchanged room exactly.
note: one sentence of at most 15 words for the owner, in the language of the request, saying what you did.
If the request is not about a house, return no floors and say so in the note.`;

export interface AiBuildResult { program: Program | null; note: string; /** AI requests left today; null when unknown. */ remaining: number | null; error: string | null }

export const aiBuild = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ prompt: z.string().trim().min(3, "Describe the house you want.").max(600, "Please keep the request under 600 characters."), current: z.string().max(2400).optional() }).parse(input))
  .handler(async ({ data, context }): Promise<AiBuildResult> => {
    const used = await context.supabase.rpc("use_ai_request");
    if (used.error) { console.error("aiBuild usage", used.error); return { program: null, note: "", remaining: null, error: "Could not start the AI builder. Please try again." }; }
    const remaining = used.data as number;
    if (remaining < 0) return { program: null, note: "", remaining: 0, error: "You have used today's 20 AI requests. They refresh tomorrow." };
    const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        instructions: PROMPT,
        input: [{ role: "user", content: [{ type: "input_text", text: data.current ? `Current plan:\n${data.current}\n\nChange: ${data.prompt}` : `Request: ${data.prompt}` }] }],
        text: { format: { type: "json_schema", name: "house_plan", schema: SCHEMA, strict: true } },
        reasoning: { effort: "low" },
        max_output_tokens: 3000,
      });
      let text = "";
      for await (const event of stream) if (event.type === "response.output_text.delta") text += event.delta;
      const raw = JSON.parse(text) as { note?: unknown };
      const program = cleanProgram(raw), note = typeof raw.note === "string" ? raw.note.slice(0, 160) : "";
      if (!program) return { program: null, note, remaining, error: note || "The AI could not plan a house from that. Try describing the rooms and the size." };
      return { program, note, remaining, error: null };
    } catch (e) {
      console.error("aiBuild", e);
      const status = e instanceof GatewayError ? e.httpStatus : undefined;
      if (status === 429) return { program: null, note: "", remaining, error: "Too many requests right now. Please try again in a minute." };
      if (status === 402) return { program: null, note: "", remaining, error: "AI credits have run out. Add credits in Settings → Plans & credits." };
      return { program: null, note: "", remaining, error: "The AI builder could not finish. Please try again." };
    }
  });
