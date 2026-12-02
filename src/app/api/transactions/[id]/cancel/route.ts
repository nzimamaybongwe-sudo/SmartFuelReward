import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasRole } from "@/server/services/auth.service";
import { cancelTransaction } from "@/server/services/transaction.service";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || !hasRole(user.role, ["ATTENDANT", "MANAGER", "ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const transaction = await cancelTransaction(id, user.id);
    return NextResponse.json({ transaction });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cancel failed." },
      { status: 400 }
    );
  }
}
