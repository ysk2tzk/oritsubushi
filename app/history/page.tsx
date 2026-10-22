import Link from "next/link";
import { BottomTabs } from "@/components/bottom-tabs";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { HistoryExportButton } from "@/components/history-export-button";
import { getHistorySummary } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function HistoryTopPage() {
  const summary = await getHistorySummary();
  const distanceFormat = new Intl.NumberFormat("ja-JP", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });

  return (
    <>
      <main className="shell">
        <div className="stack">
          <div className="card">
            <div className="card-inner stack">
              <Breadcrumbs items={[{ label: "記録を見るTop" }]} />
              <h1 className="hero-title">降りつぶし</h1>
              <dl className="history-summary">
                <div>
                  <dt>降りた駅 / 駅総数</dt>
                  <dd>
                    {summary.achievedStationCount.toLocaleString("ja-JP")} / {summary.totalStationCount.toLocaleString("ja-JP")} 駅
                  </dd>
                </div>
                <div>
                  <dt>乗った距離 / 総距離</dt>
                  <dd>
                    {distanceFormat.format(summary.achievedDistance)} / {distanceFormat.format(summary.totalDistance)} km
                  </dd>
                </div>
              </dl>
            </div>
          </div>
          <div className="card">
            <div className="card-inner history-top-actions">
              <Link className="button history-top-action" href="/history/company">
                会社別
              </Link>
              <Link className="button history-top-action" href="/history/date">
                日付別
              </Link>
              <Link className="button history-top-action" href="/history/prefecture">
                都道府県別
              </Link>
              <HistoryExportButton />
            </div>
          </div>
        </div>
      </main>
      <BottomTabs />
    </>
  );
}
