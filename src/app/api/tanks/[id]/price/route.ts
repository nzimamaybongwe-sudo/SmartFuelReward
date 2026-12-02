import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { updateTankPrice } from "@/server/services/inventory.service";

const priceSchema = z.object({
  pricePerLitreCents: z.number().int().positive(),
});

export async function PATCH(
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
    const parsed = priceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid price." }, { status: 400 });
    }

    const tank = await updateTankPrice({
      tankId: id,
      pricePerLitreCents: parsed.data.pricePerLitreCents,
      actorId: user.id,
    });
    return NextResponse.json({ tank });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Price update failed." },
      { status: 400 }
    );
  }
}
