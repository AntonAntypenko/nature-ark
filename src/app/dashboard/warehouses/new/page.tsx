import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WarehouseForm } from "../warehouse-form";

export default function NewWarehousePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/warehouses">
            <ArrowLeft className="mr-1 h-4 w-4" />
            Назад
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Новий склад</h1>
          <p className="text-muted-foreground text-sm">
            Додавання складського приміщення або холодильної камери
          </p>
        </div>
      </div>

      <WarehouseForm />
    </div>
  );
}
