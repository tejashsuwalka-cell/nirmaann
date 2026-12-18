import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ScannedPlan } from "./floors";

const num = { type: "number" } as const;
const point = { x: num, y: num, width: num };
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["walls", "doors", "windows", "furniture"],
  properties: {
    walls: { type: "array", items: { type: "object", additionalProperties: false, required: ["x1", "y1", "x2", "y2", "thickness"], properties: { x1: num, y1: num, x2: num, y2: num, thickness: num } } },
    doors: { type: "array", items: { type: "object", additionalProperties: false, required: ["x", "y", "width", "kind"], properties: { ...point, kind: { type: "string", enum: ["door", "garage"] } } } },
    windows: { type: "array", items: { type: "object", additionalProperties: false, required: ["x", "y", "width"], properties: point } },
    furniture: { type: "array", items: { type: "object", additionalProperties: false, required: ["type", "x", "y", "rotation"], properties: { type: { type: "string", enum: ["sofa", "bed", "plant", "tv_unit", "car", "rug", "dining", "kitchen", "wardrobe", "lamp", "armchair", "coffee_table", "desk", "toilet", "basin"] }, x: num, y: num, rotation: num } } },
  },
};

const PROMPT = `You read architectural floor plan images, including complex multi-room houses with garages, carports and porches. Extract the wall centre-lines, doors, windows and the furnishings listed below.
All coordinates and sizes are in METRES, x to the right and y downward, origin at the top-left of the building.
Use printed dimension labels to calibrate scale when present; otherwise assume a typical residential scale (interior doors ~0.9 m wide, a single garage ~3 m x 6 m, a car ~4.4 m long).
Snap nearly-horizontal/vertical walls to exact axis alignment and make connected walls share identical endpoints. Include every room, the garage walls and internal partitions.
Wall thickness is in metres (typically 0.15-0.3). Door and window x/y are their centre points on a wall.
Doors: kind "garage" for a vehicle door - the wide opening (about 2.4-5.5 m) of a room labelled Garage, Car Porch, Carport or Parking, or of a room with a car drawn inside, usually drawn as a long thin rectangle or dashed line across the opening rather than a swing arc. Every other door is kind "door".
Furniture: report only these types, at their centre point: "car" (a car drawn in plan; if a garage or parking room has no car drawn, still place one car per bay, centred), "sofa" (sofas and couches), "bed", "tv_unit" (TV or media console), "plant" (potted plants and indoor planters), "dining" (a dining table with its chairs, as one item), "kitchen" (a kitchen counter run with sink or hob; one item per straight run, about 3 m long), "wardrobe" (wardrobes and tall cupboards), "armchair" (single seats), "coffee_table" (low tables in front of sofas), "desk" (a desk with its chair, as one item), "toilet" (WC), "basin" (wash basins and vanities), "rug" (carpets drawn as outlines under furniture), "lamp" (floor lamps). Leave out everything else (loose chairs, baths, showers, appliances).
Furniture rotation is in degrees clockwise. 0 means: the back of the item - sofa or armchair back, bed headboard, TV unit, kitchen counter, wardrobe or basin back, toilet cistern, or the side of a desk away from its chair - is toward the top of the image, and the long side of a dining table, coffee table or rug runs left to right; a car's nose points to the right. So a car parked nose-down is 90, a sofa whose back is against the right-hand wall is 90.
Ignore text, hatching and dimension lines. If the image is not a floor plan, return empty arrays.`;

export const scanBlueprint = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { image: string }) => {
    if (typeof input?.image !== "string" || !/^data:image\/(png|jpe?g|webp);base64,/.test(input.image)) throw new Error("Only a house blueprint image works here — upload a PNG, JPG or WebP of a floor plan.");
    if (input.image.length > 5_500_000) throw new Error("Please use a blueprint image under 4 MB.");
    return input;
  })
  .handler(async ({ data }): Promise<{ plan: ScannedPlan | null; error: string | null }> => {
    const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        instructions: PROMPT,
        input: [{ role: "user", content: [{ type: "input_text", text: "Extract this floor plan." }, { type: "input_image", image_url: data.image, detail: "high" }] }],
        text: { format: { type: "json_schema", name: "floor_plan", schema: SCHEMA, strict: true } },
        reasoning: { effort: "medium" },
      });
      let text = "";
      for await (const event of stream) if (event.type === "response.output_text.delta") text += event.delta;
      const plan = JSON.parse(text) as ScannedPlan;
      if (!plan || !Array.isArray(plan.walls) || plan.walls.length === 0) return { plan: null, error: "This doesn't look like a house blueprint — please upload a clear floor plan image." };
      return { plan, error: null };
    } catch (e) {
      console.error("scanBlueprint", e);
      const status = e instanceof GatewayError ? e.httpStatus : undefined;
      if (status === 429) return { plan: null, error: "Too many requests right now. Please try again in a minute." };
      if (status === 402) return { plan: null, error: "AI credits have run out. Add credits in Settings → Plans & credits." };
      return { plan: null, error: "Could not read this blueprint. Try a clearer, straight-on image." };
    }
  });
