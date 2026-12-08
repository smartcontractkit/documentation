/** @jsxImportSource preact */
import { clsx } from "~/lib/clsx/clsx.ts"
import tableStyles from "./Tables.module.css"
import atlasStyles from "./AtlasContractsTable.module.css"
import { SVR2_FEEDS } from "../utils/svr2Feeds.ts"

export const Svr2FeedTable = () => (
  <div className={tableStyles.tableWrapper}>
    <table className={clsx(tableStyles.table, atlasStyles.atlasTable)}>
      <thead>
        <tr>
          <th>Feed</th>
          <th>Data Streams feed ID</th>
        </tr>
      </thead>
      <tbody>
        {SVR2_FEEDS.map(({ pair, feedId }) => (
          <tr key={feedId}>
            <td>{pair}</td>
            <td>
              <div className={tableStyles.assetAddress}>
                <button
                  className={clsx(tableStyles.copyBtn, "copy-iconbutton")}
                  data-clipboard-text={feedId}
                  aria-label="Copy feed ID to clipboard"
                >
                  <img src="/assets/icons/copyIcon.svg" alt="copy to clipboard" />
                </button>
                <span className={tableStyles.streamAddress}>{feedId}</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
