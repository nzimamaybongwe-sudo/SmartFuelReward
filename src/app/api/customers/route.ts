import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, hasRole } from "@/server/services/auth.service";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !hasRole(user.role, ["ATTENDANT", "MANAGER", "ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const query = (req.nextUrl.searchParams.get("query") || "").trim();
  const customers = await prisma.customer.findMany({
    where: query
      ? {
          OR: [
            { memberCode: { contains: query } },
            { user: { name: { contains: query } } },
            { user: { phone: { contains: query } } },
          ],
        }
      : undefined,
    include: {
      user: { select: { id: true, name: true, phone: true, email: true } },
    },
    take: 25,
    orderBy: { joinedAt: "desc" },
  });

  return NextResponse.json({ customers });
}
