import { NextRequest, NextResponse } from "next/server";
import { isValidFirstAchievedOn } from "@/lib/date-code";
import { updateSectionRecord } from "@/lib/domain";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ sectionId: string }> }
) {
  try {
    const { sectionId } = await params;
    const body = (await request.json()) as {
      first_achieved_on: string | null;
      note: string | null;
    };

    if (!isValidFirstAchievedOn(body?.first_achieved_on)) {
      return NextResponse.json({ error: "有効な年月日を入力してください。" }, { status: 400 });
    }

    await updateSectionRecord(Number(sectionId), {
      first_achieved_on: body.first_achieved_on,
      note: body.note?.trim() || null
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "更新に失敗しました。" },
      { status: 500 }
    );
  }
}
