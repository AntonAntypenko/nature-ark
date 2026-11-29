import { getInventoryItems } from "@/server/services/inventory";
import { getLatestMarketSyncLog } from "@/server/services/market";
import { deleteInventoryAction } from "@/server/actions/inventory";
import { InventoryEditDialog } from "./inventory-edit-dialog";
import { MarketSyncButton } from "./market-sync-button";
import { CreateInventoryModal } from "@/components/modals/create-inventory-modal";

export const maxDuration = 60;

export default async function Page() {
  const [items, latestSyncLog] = await Promise.all([
    getInventoryItems(),
    getLatestMarketSyncLog(),
  ]);

  return (
    <div className="p-6 font-sans">
      <h1 className="mb-6 text-2xl font-bold">Inventory Management</h1>

      <div className="my-4 flex flex-wrap items-start justify-between gap-4">
        <CreateInventoryModal
          buttonIcon={
            <span className="text-lg leading-none">+ Add new item</span>
          }
          buttonClassName="flex items-center justify-center rounded bg-gray-800 px-3 py-2 text-white hover:bg-black transition-colors"
        />

        <MarketSyncButton latestSyncLog={latestSyncLog} />
      </div>

      <table className="w-full border-collapse border text-left">
        <thead>
          <tr className="bg-gray-50">
            <th className="border p-3">Name</th>
            <th className="border p-3">Category</th>
            <th className="border p-3">Unit</th>
            <th className="border p-3">Target Stock</th>
            <th className="border p-3">Current Stock</th>
            <th className="border p-3">Market Price</th>
            <th className="border p-3">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map(item => (
            <tr key={item.id}>
              <td className="border p-3 font-medium">{item.name}</td>
              <td className="border p-3">{item.category}</td>
              <td className="border p-3">{item.unit}</td>
              <td className="border p-3">{item.target_stock}</td>
              <td className="border p-3">{item.current_stock}</td>
              <td className="border p-3">
                {item.market_avg_price !== null ? (
                  <div>
                    <div className="font-medium">
                      {Number(item.market_avg_price).toFixed(2)} UAH
                    </div>
                    {item.market_min_price !== null && (
                      <div className="text-xs text-gray-500">
                        min: {Number(item.market_min_price).toFixed(2)} UAH
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-sm text-gray-400">
                    {item.cpv_code ? "Not synced" : "No CPV"}
                  </span>
                )}
              </td>
              <td className="border p-3">
                <div className="flex items-center gap-4">
                  <InventoryEditDialog item={item} />
                  <form
                    action={async () => {
                      "use server";
                      await deleteInventoryAction(item.id);
                    }}
                  >
                    <button
                      type="submit"
                      className="text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </form>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
