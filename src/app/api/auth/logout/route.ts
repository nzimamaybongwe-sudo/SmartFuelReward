import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/server/services/auth.service";
import { logAudit } from "@/server/services/audit.service";

export async function POST() {
  const user = await getSessionUser();
  if (user) {
    await logAudit({
      actorId: user.id,
      action: "USER_LOGOUT",
      entity: "User",
      entityId: user.id,
    });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
