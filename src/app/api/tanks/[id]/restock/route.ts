import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { recordRestock } from "@/server/services/inventory.service";

const restockSchema = z.object({
  litres: z.number().positive(),
  supplier: z.string().max(120).optional(),
  deliveryRef: z.string().max(120).optional(),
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
    const parsed = restockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid restock payload." }, { status: 400 });
    }

    const tank = await recordRestock({
      tankId: id,
      litres: parsed.data.litres,
      supplier: parsed.data.supplier,
      deliveryRef: parsed.data.deliveryRef,
      actorId: user.id,
    });
    return NextResponse.json({ tank });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Restock failed." },
      { status: 400 }
    );
  }
}
