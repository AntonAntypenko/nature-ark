import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getEnclosures } from "@/server/services/enclosures";
import { Button } from "@/components/ui/button";
import { AnimalForm } from "../animal-form";

export default async function NewAnimalPage() {
  const enclosures = await getEnclosures();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/animals">
            <ArrowLeft className="mr-1 h-4 w-4" />
            Назад
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Нова тварина</h1>
          <p className="text-muted-foreground text-sm">
            Додавання тварини до каталогу зоопарку
          </p>
        </div>
      </div>

      <AnimalForm enclosures={enclosures} />
    </div>
  );
}
