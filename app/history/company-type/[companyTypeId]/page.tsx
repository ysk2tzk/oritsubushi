import { notFound } from "next/navigation";
import Link from "next/link";
import { BottomTabs } from "@/components/bottom-tabs";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { getCompaniesByType, getCompanyTypes, getDisplayCompanyTypeName } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function CompanyTypePage({
  params
}: {
  params: Promise<{ companyTypeId: string }>;
}) {
  const { companyTypeId } = await params;
  if (!Number.isSafeInteger(Number(companyTypeId)) || Number(companyTypeId) <= 0) {
    notFound();
  }
  const typeId = Number(companyTypeId);
  const [companyTypes, companies] = await Promise.all([
    getCompanyTypes(),
    getCompaniesByType(typeId)
  ]);
  const companyType = companyTypes.find((item) => item.id === typeId);
  if (!companyType || typeId > 4) {
    notFound();
  }
  const companyTypeName = getDisplayCompanyTypeName(companyType?.name ?? "会社種別");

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
                  { label: `${companyTypeName}会社一覧` }
                ]}
              />
              <h1 className="hero-title">{companyTypeName}</h1>
              <p className="subtle">会社を選ぶと、対象会社の路線一覧へ進みます。</p>
            </div>
          </div>
          <div className="grid-list">
            {companies.map((company) => (
              <Link key={company.id} href={`/history/company/${company.id}`} className="list-link">
                <strong>{company.name}</strong>
                <span className="subtle">{company.note || "路線一覧へ"}</span>
              </Link>
            ))}
          </div>
        </div>
      </main>
      <BottomTabs />
    </>
  );
}
