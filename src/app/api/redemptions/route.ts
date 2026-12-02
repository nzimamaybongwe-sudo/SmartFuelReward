import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/server/services/auth.service";
import { redeemReward } from "@/server/services/loyalty.service";

const redeemSchema = z.object({
  rewardId: z.string().uuid(),
  stationId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !user.customerProfile) {
    return NextResponse.json({ error: "Customer profile required." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = redeemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid reward selection." }, { status: 400 });
    }

    const result = await redeemReward({
      customerId: user.customerProfile.id,
      rewardId: parsed.data.rewardId,
      stationId: parsed.data.stationId ?? null,
      actorId: user.id,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Redemption failed." },
      { status: 400 }
    );
  }
}
