import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { runStationForecast } from "@/server/services/forecast.service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || !hasRole(user.role, ["MANAGER", "ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const fuelTypeId = req.nextUrl.searchParams.get("fuelTypeId");
    const horizon = Number(req.nextUrl.searchParams.get("horizon") || 7);

    if (!fuelTypeId) {
      return NextResponse.json({ error: "fuelTypeId is required" }, { status: 400 });
    }

    const forecast = await runStationForecast(id, fuelTypeId, Math.min(14, Math.max(3, horizon)));
    return NextResponse.json({ forecast });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Forecast failed." },
      { status: 400 }
    );
  }
}
