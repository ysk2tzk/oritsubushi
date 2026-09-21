import { notFound } from "next/navigation";
import { MultiSectionRecordForm } from "@/components/multi-section-record-form";
import { getCompany, getCompanyType, getDisplayCompanyTypeName, getLine, getOrderedLinePath } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function LineSectionsPage({
  params
}: {
  params: Promise<{ lineId: string }>;
}) {
  const { lineId } = await params;
  if (!Number.isSafeInteger(Number(lineId)) || Number(lineId) <= 0) {
    notFound();
  }
  const lineIdNumber = Number(lineId);
  const [line, { stations }] = await Promise.all([
    getLine(lineIdNumber),
    getOrderedLinePath(lineIdNumber)
  ]);
  const company = await getCompany(line.company_id);
  const companyType = await getCompanyType(company.company_type === 5 ? 3 : company.company_type);
  const companyTypeName = getDisplayCompanyTypeName(companyType.name);

  return (
    <MultiSectionRecordForm
      endpoint={`/api/lines/${line.id}/sections`}
      returnHref={`/history/line/${line.id}`}
      title="複数区間記録"
      stations={stations.map((station) => ({ id: station.id, name: station.name }))}
      breadcrumbs={[
        { label: "記録を見るTop", href: "/history" },
        { label: "会社別", href: "/history/company" },
        {
          label: `${companyTypeName}会社一覧`,
          href: `/history/company-type/${company.company_type === 5 ? 3 : company.company_type}`
        },
        { label: "路線一覧", href: `/history/company/${company.id}` },
        { label: line.name, href: `/history/line/${line.id}` },
        { label: "複数区間記録" }
      ]}
    />
  );
}
