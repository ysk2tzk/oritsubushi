"use client";

import { useRecordFeedback } from "@/components/record-feedback";
import { useState } from "react";
import { BottomTabs } from "@/components/bottom-tabs";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { DateWheel } from "@/components/date-wheel";
import { DateParts, encodeFirstAchievedOn } from "@/lib/date-code";

type StationOption = {
  id: number;
  name: string;
};

type Props = {
  endpoint: string;
  returnHref: string;
  title: string;
  subtitle?: string;
  stations: StationOption[];
  breadcrumbs: Array<{ label: string; href?: string }>;
};

function getTodayDateParts(): DateParts {
  const today = new Date();
  return {
    year: String(today.getFullYear()),
    month: String(today.getMonth() + 1).padStart(2, "0"),
    day: String(today.getDate()).padStart(2, "0")
  };
}

export function MultiSectionRecordForm({
  endpoint,
  returnHref,
  title,
  subtitle,
  stations,
  breadcrumbs
}: Props) {
  const returnWithFeedback = useRecordFeedback();
  const [fromIndex, setFromIndex] = useState(0);
  const [toIndex, setToIndex] = useState(1);
  const [dateValue, setDateValue] = useState<DateParts>(getTodayDateParts());
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const stationOptions = stations.map((station, index) => ({ ...station, index }));
  const fromOptions = stationOptions.slice(0, -1);
  const toOptions = stationOptions.filter((station) => station.index > fromIndex);
  const validRange = Boolean(stations[fromIndex] && stations[toIndex] && fromIndex < toIndex);

  async function submit() {
    setSubmitting(true);
    setMessage(null);

    try {
      if (!validRange) {
        throw new Error("発駅と着駅の選択を見直してください。");
      }
      const firstAchievedOn = encodeFirstAchievedOn(dateValue);
      if (!firstAchievedOn) {
        throw new Error("年月日を入力してください。");
      }

      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from_station_id: stations[fromIndex].id,
          to_station_id: stations[toIndex].id,
          first_achieved_on: firstAchievedOn
        })
      });

      const result = (await response.json()) as { error?: string; updatedCount?: number };
      if (!response.ok) {
        throw new Error(result.error ?? "更新に失敗しました。");
      }

      returnWithFeedback(
        returnHref,
        (result.updatedCount ?? 0) > 0
          ? `${result.updatedCount}区間を記録しました。`
          : "更新対象の未記録区間はありませんでした。"
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "更新に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="shell">
        <div className="stack">
          <div className="card">
            <div className="card-inner stack">
              <Breadcrumbs items={breadcrumbs} />
              <div>
                <h1 className="hero-title">{title}</h1>
                {subtitle ? <p className="subtle">{subtitle}</p> : null}
              </div>
              <div className="field">
                <label htmlFor="from-station">発駅</label>
                <select
                  id="from-station"
                  value={fromIndex}
                  disabled={fromOptions.length === 0}
                  onChange={(event) => {
                    const nextFromIndex = Number(event.target.value);
                    setFromIndex(nextFromIndex);
                    if (toIndex <= nextFromIndex) {
                      setToIndex(nextFromIndex + 1);
                    }
                  }}
                >
                  {fromOptions.map((station) => (
                    <option key={station.index} value={station.index}>
                      {station.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="to-station">着駅</label>
                <select
                  id="to-station"
                  value={toIndex}
                  disabled={toOptions.length === 0}
                  onChange={(event) => setToIndex(Number(event.target.value))}
                >
                  {toOptions.map((station) => (
                    <option key={station.index} value={station.index}>
                      {station.name}
                    </option>
                  ))}
                </select>
              </div>
              <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
                <legend>初回達成日</legend>
                <DateWheel value={dateValue} onChange={setDateValue} />
              </fieldset>
              {message ? <div className="pill">{message}</div> : null}
              <span className="subtle">既に記録済みの区間は更新しません。</span>
              <div className="form-actions">
                <button
                  className="button"
                  disabled={submitting}
                  onClick={() => {
                    setMessage(null);
                    setDateValue(getTodayDateParts());
                  }}
                  type="button"
                >
                  今日、乗りました
                </button>
                <div className="form-actions-right">
                  <button
                    className="button"
                    disabled={submitting || !validRange}
                    onClick={() => void submit()}
                    type="button"
                  >
                    記録する
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <BottomTabs activeHref="/record" />
    </>
  );
}
