import { NextRequest, NextResponse } from "next/server";
import { getNearbyStations } from "@/lib/domain";

export async function GET(request: NextRequest) {
  const lat = request.nextUrl.searchParams.get("lat");
  const lng = request.nextUrl.searchParams.get("lng");
  const latitude = Number(lat);
  const longitude = Number(lng);

  if (
    !lat?.trim() || !lng?.trim() ||
    !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
    latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180
  ) {
    return NextResponse.json({ error: "有効な lat と lng が必要です。" }, { status: 400 });
  }

  try {
    const stations = await getNearbyStations(latitude, longitude);
    return NextResponse.json({ stations });
  } catch (error) {
    console.error("Nearby station lookup failed.", error);
    return NextResponse.json({ error: "周辺駅の取得に失敗しました。" }, { status: 500 });
  }
}
