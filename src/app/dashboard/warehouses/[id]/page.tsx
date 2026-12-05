import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getWarehouseById } from "@/server/services/warehouses";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { WarehouseForm } from "../warehouse-form";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function WarehouseDetailPage({ params }: Props) {
  const { id } = await params;
  const warehouse = await getWarehouseById(id);

  if (!warehouse) {
    notFound();
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/warehouses">
            <ArrowLeft className="mr-1 h-4 w-4" />
            Усі склади
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {warehouse.name}
          </h1>
          <p className="text-muted-foreground text-sm">
            Зайнято {warehouse.usedVolumeM3.toFixed(2)} з{" "}
            {warehouse.capacity_m3.toFixed(1)} м³ ({warehouse.occupancyPercent}
            %) · Вільно {warehouse.freeVolumeM3.toFixed(2)} м³
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <WarehouseForm warehouse={warehouse} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Запаси в приміщенні ({warehouse.itemsCount})
            </CardTitle>
            <CardDescription>
              Розрахунок зайнятого об&apos;єму за щільністю корму (V = m / ρ)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {warehouse.items.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                До цього складу ще не прив&apos;язано жодної позиції.
              </p>
            ) : (
              <div className="divide-y rounded-md border">
                {warehouse.items.map(item => {
                  const maxExtraUnits = Math.floor(
                    warehouse.freeVolumeM3 * item.density_kg_m3
                  );

                  return (
                    <div key={item.id} className="space-y-0.5 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-foreground font-medium">
                          {item.name}
                        </span>
                        <span className="shrink-0 font-semibold">
                          {item.volume_m3.toFixed(2)} м³
                        </span>
                      </div>
                      <div className="text-muted-foreground flex items-center justify-between gap-2">
                        <span>
                          Залишок: {item.current_stock.toFixed(1)} {item.unit} ·
                          ρ={item.density_kg_m3}
                        </span>
                        <span>
                          вміститься ще ~{maxExtraUnits.toLocaleString("uk-UA")}{" "}
                          {item.unit}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
