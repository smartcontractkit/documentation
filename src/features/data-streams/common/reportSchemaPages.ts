/** The report schema pages that ReportSchemaTabs links between; shared with the markdown variant. */
const allReportSchemaPages: { name: string; url: string; deprecated?: boolean }[] = [
  {
    name: "Crypto Standard (v2)",
    url: "/data-streams/reference/report-schema-v2",
  },
  {
    name: "Crypto Advanced (v3)",
    url: "/data-streams/reference/report-schema-v3",
  },
  {
    name: "Crypto Advanced (v3) - DEX State Price",
    url: "/data-streams/reference/report-schema-v3-dex",
  },
  {
    name: "RWA (v4)",
    url: "/data-streams/reference/report-schema-v4",
    deprecated: true,
  },
  {
    name: "Redemption Rates (v7)",
    url: "/data-streams/reference/report-schema-v7",
  },
  {
    name: "RWA Standard (v8)",
    url: "/data-streams/reference/report-schema-v8",
  },
  {
    name: "RWA Advanced (v11)",
    url: "/data-streams/reference/report-schema-v11",
  },
  {
    name: "Futures (v14)",
    url: "/data-streams/reference/report-schema-v14",
  },
  {
    name: "SmartData (v9)",
    url: "/data-streams/reference/report-schema-v9",
  },
  {
    name: "Tokenized Asset (v10)",
    url: "/data-streams/reference/report-schema-v10",
  },
]

export const REPORT_SCHEMA_TABS_HEADER = {
  title: "Available Report Schemas",
  description: "Choose the schema version you want to explore.",
}

/** Deprecated schemas are listed only on their own page. */
export function reportSchemaPagesFor(currentPath: string): { name: string; url: string }[] {
  const normalized = currentPath.replace(/\/$/, "")
  const isOnDeprecatedPage = allReportSchemaPages.some((page) => page.deprecated && normalized === page.url)
  return allReportSchemaPages
    .filter((page) => !page.deprecated || isOnDeprecatedPage)
    .map(({ name, url }) => ({ name, url }))
}
