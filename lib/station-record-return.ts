type RecordOrigin = {
  returnTo?: string;
  from?: string;
  lineId?: string;
};

export function getStationRecordReturnHref({ returnTo, from, lineId }: RecordOrigin): string {
  // Only accept the station-list routes that provide an explicit return path.
  if (
    typeof returnTo === "string" &&
    (/^\/history\/date\/(?:\d{4}|unknown)(?:\/(?:\d{1,2}|unknown)){0,2}$/.test(returnTo) ||
      /^\/history\/prefecture\/(?:%[0-9a-fA-F]{2}|[^./?#\\%\s])+$/.test(returnTo))
  ) {
    return returnTo;
  }

  const id = Number(lineId);
  if (Number.isSafeInteger(id) && id > 0) {
    if (from === "history-line") {
      return `/history/line/${id}`;
    }
    if (from === "line") {
      return `/record/line/${id}`;
    }
  }

  return from === "nearby" ? "/" : "/record";
}
