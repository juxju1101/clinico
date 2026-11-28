import { NextResponse } from "next/server";
import { z } from "zod";

export const maxDuration = 30;

const ChatRequestSchema = z.object({
  roleName: z.string().min(1),
  patientName: z.string().min(1),
  patientSummary: z.string().min(1),
  difficulty: z.number().int().min(1).max(10),
  systemPrompt: z.string().min(1).optional(),
  messages: z
    .array(
      z.object({
        speaker: z.enum(["doctor", "patient"]),
        text: z.string().min(1),
      })
    )
    .min(1),
});

function buildFallbackReply(
  roleIdOrName: string,
  difficulty: number,
  lastDoctorMessage: string
): { reply: string; emotion: "neutral" | "anxious" | "cooperative" | "defensive" | "in_pain" | "relieved" } {
  const q = lastDoctorMessage.toLowerCase();
  const isGuarded = difficulty >= 6;
  const role = roleIdOrName.toLowerCase();

  if (q.includes("hello") || q.includes("hi") || q.includes("how are you") || q.includes("hallo")) {
    return {
      reply: isGuarded
        ? "Hi. Honestly I wasn't even sure I needed to come in today, I'm just a bit worn out."
        : "Hello doctor, thanks for seeing me. I've been feeling quite uncomfortable since yesterday.",
      emotion: isGuarded ? "defensive" : "cooperative",
    };
  }

  if (q.includes("pain") || q.includes("hurt") || q.includes("schmerz") || q.includes("ache") || q.includes("feel")) {
    if (role.includes("physio")) {
      return {
        reply: isGuarded
          ? "It's mostly a dull stiffness in my lower back when I sit too long. Maybe a bit of pulling down my right leg, nothing dramatic."
          : "It's a sharp pulling sensation right in my lower back that shoots down the back of my right thigh when I bend forward.",
        emotion: "in_pain",
      };
    }
    if (role.includes("cardio") || role.includes("emergency")) {
      return {
        reply: isGuarded
          ? "It's not really sharp pain, just a heavy tightness right in the middle of my chest. Probably indigestion."
          : "It feels like a heavy pressure across my chest, and earlier it briefly crept up toward my left shoulder.",
        emotion: "anxious",
      };
    }
    return {
      reply: "It's more of a constant discomfort that gets worse toward the evening, especially when I'm tired.",
      emotion: "in_pain",
    };
  }

  if (q.includes("when") || q.includes("long") || q.includes("start") || q.includes("seit") || q.includes("wann")) {
    return {
      reply: isGuarded
        ? "I don't know, maybe a couple weeks ago? It comes and goes so I didn't pay much attention until lately."
        : "It started gradually about two weeks ago and has become noticeably more frequent over the last three days.",
      emotion: "neutral",
    };
  }

  if (q.includes("med") || q.includes("pill") || q.includes("allergy") || q.includes("medikament")) {
    return {
      reply: isGuarded
        ? "I had a prescription from last year, though I ran out a couple weeks ago and felt fine without it. No allergies."
        : "I occasionally take ibuprofen for discomfort, and I have no known medication allergies.",
      emotion: "cooperative",
    };
  }

  if (q.includes("sleep") || q.includes("stress") || q.includes("work") || q.includes("schlaf")) {
    return {
      reply:
        "Sleep hasn't been great—I wake up several times a night and work has been pretty demanding lately.",
      emotion: "anxious",
    };
  }

  if (q.includes("understand") || q.includes("worry") || q.includes("sorry") || q.includes("help")) {
    return {
      reply:
        "Thank you for listening—that actually helps a lot. To be honest, I have been a little worried about what might be causing this.",
      emotion: "relieved",
    };
  }

  return {
    reply: isGuarded
      ? "Could you be a bit more specific? I'm not sure how that relates to why I'm here."
      : "That's a good question—I noticed it mostly happens during my normal daily routine, and resting helps a little.",
    emotion: isGuarded ? "defensive" : "cooperative",
  };
}

export async function POST(request: Request) {
  let parsedBody: z.infer<typeof ChatRequestSchema>;
  try {
    const json = await request.json();
    const parsed = ChatRequestSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid chat payload" },
        { status: 400 }
      );
    }
    parsedBody = parsed.data;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const { roleName, patientName, patientSummary, difficulty, systemPrompt: customSystemPrompt, messages } =
    parsedBody;
  const lastDoctorMessage =
    [...messages].reverse().find((m) => m.speaker === "doctor")?.text ?? "";

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const fallback = buildFallbackReply(roleName, difficulty, lastDoctorMessage);
    return NextResponse.json({
      reply: fallback.reply,
      emotion: fallback.emotion,
      source: "local",
    });
  }

  try {
    const systemPrompt = customSystemPrompt
      ? [
          customSystemPrompt,
          "",
          'Return JSON: {"reply": "...", "emotion": "neutral|anxious|cooperative|defensive|in_pain|relieved"}',
        ].join("\n")
      : [
          `You are roleplaying as patient ${patientName} consulting a ${roleName}.`,
          `Case background: ${patientSummary}`,
          `Difficulty level: ${difficulty}/10 (1 = very open & cooperative, 10 = guarded, anxious, or tangential).`,
          "Respond naturally in 1–3 concise spoken sentences using everyday lay language (no medical jargon).",
          "Reply in the same language the practitioner uses (English or German).",
          'Return JSON: {"reply": "...", "emotion": "neutral|anxious|cooperative|defensive|in_pain|relieved"}',
        ].join("\n");

    const aiMessages = [
      { role: "system" as const, content: systemPrompt },
      ...messages.map((m) => ({
        role: (m.speaker === "doctor" ? "user" : "assistant") as
          | "user"
          | "assistant",
        content: m.text,
      })),
    ];

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.7,
        max_tokens: 180,
        response_format: { type: "json_object" },
        messages: aiMessages,
      }),
    });

    if (!response.ok) {
      const fallback = buildFallbackReply(roleName, difficulty, lastDoctorMessage);
      return NextResponse.json({
        reply: fallback.reply,
        emotion: fallback.emotion,
        source: "local",
      });
    }

    const data = await response.json();
    const raw = data?.choices?.[0]?.message?.content;
    if (typeof raw === "string") {
      const parsedJson = JSON.parse(raw) as {
        reply?: string;
        emotion?: string;
      };
      if (parsedJson.reply) {
        return NextResponse.json({
          reply: parsedJson.reply,
          emotion: parsedJson.emotion ?? "neutral",
          source: "openai",
        });
      }
    }
  } catch {
    // Fall back gracefully
  }

  const fallback = buildFallbackReply(roleName, difficulty, lastDoctorMessage);
  return NextResponse.json({
    reply: fallback.reply,
    emotion: fallback.emotion,
    source: "local",
  });
}
