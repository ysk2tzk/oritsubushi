import Link from "next/link";
import { BottomTabs } from "@/components/bottom-tabs";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { getCompanyTypes, getDisplayCompanyTypeName } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function HistoryCompanyIndexPage() {
  const companyTypes = (await getCompanyTypes()).filter((companyType) => companyType.id >= 1 && companyType.id <= 4);

  return (
    <>
      <main className="shell">
        <div className="stack">
          <div className="card">
            <div className="card-inner stack">
              <Breadcrumbs
                items={[
                  { label: "記録を見るTop", href: "/history" },
                  { label: "会社別" }
                ]}
              />
              <h1 className="hero-title">会社別</h1>
            </div>
          </div>
          <div className="grid-list">
            {companyTypes.map((companyType) => (
              <Link
                key={companyType.id}
                href={`/history/company-type/${companyType.id}`}
                className="list-link"
              >
                <strong>{getDisplayCompanyTypeName(companyType.name)}</strong>
                <span className="subtle">会社一覧へ</span>
              </Link>
            ))}
          </div>
        </div>
      </main>
      <BottomTabs />
    </>
  );
}
