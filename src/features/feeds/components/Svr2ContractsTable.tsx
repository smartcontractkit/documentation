/** @jsxImportSource preact */
import { clsx } from "~/lib/clsx/clsx.ts"
import tableStyles from "./Tables.module.css"
import atlasStyles from "./AtlasContractsTable.module.css"
import { AddressCell } from "./AtlasContractsTable.tsx"
import { SVR2_CHAINS, SVR2_CONTRACTS } from "../utils/svr2Contracts.ts"

export const Svr2ContractsTable = ({ network = "arbitrum" }: { network?: string }) => {
  const entry = SVR2_CONTRACTS[network]
  const chain = SVR2_CHAINS.find((c) => c.key === network)
  if (!entry) return null

  if (!entry.published) {
    return <p>SVR 2.0 contracts on {chain?.label ?? network} are not published yet.</p>
  }

  return (
    <div className={tableStyles.tableWrapper}>
      <table className={clsx(tableStyles.table, atlasStyles.atlasTable)}>
        <thead>
          <tr>
            <th>Contract</th>
            <th>Address</th>
          </tr>
        </thead>
        <tbody>
          {entry.contracts.map((row) => (
            <tr key={row.label}>
              <td>{row.label}</td>
              <td>
                <AddressCell address={row.address} explorerUrl={entry.explorerUrl} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
