import { notFound } from "next/navigation";
import type { BreadcrumbItem } from "@/components/breadcrumbs";
import { getCompanyType, getDisplayCompanyTypeName, getLineTimeline } from "@/lib/domain";

export async function getCompanyHistoryBreadcrumbs(
  lineId: string,
  target: { stationId: number } | { sectionId: number }
): Promise<BreadcrumbItem[]> {
  const id = Number(lineId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    notFound();
  }

  const { company, line, items } = await getLineTimeline(id);
  const belongsToLine = items.some((item) =>
    "stationId" in target
      ? item.type === "station" && item.station.id === target.stationId
      : item.type === "section" && item.section.id === target.sectionId
  );
  if (!belongsToLine) {
    notFound();
  }

  // Company type 5 is listed under type 3, just as in the recording flow.
  const companyTypeId = company.company_type === 5 ? 3 : company.company_type;
  const companyType = await getCompanyType(companyTypeId);
  return [
    { label: "記録を見るTop", href: "/history" },
    { label: "会社別", href: "/history/company" },
    {
      label: `${getDisplayCompanyTypeName(companyType.name)}会社一覧`,
      href: `/history/company-type/${companyTypeId}`
    },
    { label: "路線一覧", href: `/history/company/${company.id}` },
    { label: line.name, href: `/history/line/${line.id}` }
  ];
}
