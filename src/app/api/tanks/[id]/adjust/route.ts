import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { recordAdjustment } from "@/server/services/inventory.service";

const adjustSchema = z.object({
  dipLitres: z.number().min(0),
  reason: z.string().min(3, "Reason is required"),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || !hasRole(user.role, ["MANAGER", "ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = adjustSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid adjustment." },
        { status: 400 }
      );
    }

    const result = await recordAdjustment({
      tankId: id,
      dipLitres: parsed.data.dipLitres,
      reason: parsed.data.reason,
      actorId: user.id,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Adjustment failed." },
      { status: 400 }
    );
  }
}
