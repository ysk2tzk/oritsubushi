import { notFound } from "next/navigation";
import Link from "next/link";
import { BottomTabs } from "@/components/bottom-tabs";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { getCompany, getCompanyType, getDisplayCompanyTypeName, getLinesByCompany } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function CompanyPage({
  params
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  if (!Number.isSafeInteger(Number(companyId)) || Number(companyId) <= 0) {
    notFound();
  }
  const id = Number(companyId);
  const company = await getCompany(id);
  const [companyType, lines] = await Promise.all([
    getCompanyType(company.company_type === 5 ? 3 : company.company_type),
    getLinesByCompany(id)
  ]);
  const companyTypeName = getDisplayCompanyTypeName(companyType.name);

  return (
    <>
      <main className="shell">
        <div className="stack">
          <div className="card">
            <div className="card-inner stack">
              <Breadcrumbs
                items={[
                  { label: "記録を見るTop", href: "/history" },
                  { label: "会社別", href: "/history/company" },
                  {
                    label: `${companyTypeName}会社一覧`,
                    href: `/history/company-type/${company.company_type === 5 ? 3 : company.company_type}`
                  },
                  { label: "路線一覧" }
                ]}
              />
              <h1 className="hero-title">{company.name}</h1>
              <p className="subtle">路線を選ぶと、駅と区間を並べた記録画面に進みます。</p>
            </div>
          </div>
          <div className="grid-list">
            {lines.map((line) => (
              <Link key={line.id} href={`/history/line/${line.id}`} className="list-link">
                <strong>{line.name}</strong>
              </Link>
            ))}
          </div>
        </div>
      </main>
      <BottomTabs />
    </>
  );
}
