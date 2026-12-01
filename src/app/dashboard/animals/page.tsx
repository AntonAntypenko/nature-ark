import Link from "next/link";
import { getAnimals } from "@/server/services/animals";
import { deleteAnimalAction } from "@/server/actions/animals";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { AnimalStatus, DietCategory } from "@/shared/schemas/animal";

const STATUS_LABELS: Record<AnimalStatus, string> = {
  healthy: "Здорова",
  sick: "Хвора",
  quarantine: "Карантин",
  recovery: "Відновлення",
};

const STATUS_STYLES: Record<AnimalStatus, string> = {
  healthy: "bg-emerald-100 text-emerald-800",
  sick: "bg-red-100 text-red-800",
  quarantine: "bg-amber-100 text-amber-800",
  recovery: "bg-blue-100 text-blue-800",
};

const DIET_LABELS: Record<DietCategory, string> = {
  carnivore: "Хижак",
  herbivore: "Травоїдна",
  omnivore: "Всеїдна",
  piscivore: "Рибоїдна",
};

export default async function AnimalsPage() {
  const animals = await getAnimals();

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Каталог тварин</h1>
          <p className="text-muted-foreground text-sm">
            Усього в обліку: {animals.length}
          </p>
        </div>

        <Button asChild>
          <Link href="/dashboard/animals/new">+ Додати тварину</Link>
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {animals.length === 0 ? (
            <div className="text-muted-foreground py-12 text-center text-sm">
              Тварин ще не додано. Натисніть «+ Додати тварину», щоб створити
              першу картку.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-muted/40 text-muted-foreground border-b text-xs">
                    <th className="p-3 font-medium">Інв. №</th>
                    <th className="p-3 font-medium">Ім&apos;я</th>
                    <th className="p-3 font-medium">Вид</th>
                    <th className="p-3 font-medium">Вольєр</th>
                    <th className="p-3 font-medium">Стан</th>
                    <th className="p-3 font-medium">Тип харчування</th>
                    <th className="p-3 font-medium">Вага</th>
                    <th className="p-3 text-right font-medium">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {animals.map(animal => (
                    <tr key={animal.id} className="hover:bg-muted/30">
                      <td className="text-muted-foreground p-3 font-mono text-xs whitespace-nowrap">
                        {animal.inventory_number}
                      </td>
                      <td className="p-3 font-medium">
                        <Link
                          href={`/dashboard/animals/${animal.id}`}
                          className="text-primary hover:underline"
                        >
                          {animal.name}
                        </Link>
                      </td>
                      <td className="p-3">
                        <div>{animal.species}</div>
                        {animal.scientific_name && (
                          <div className="text-muted-foreground text-xs italic">
                            {animal.scientific_name}
                          </div>
                        )}
                      </td>
                      <td className="text-muted-foreground p-3">
                        {animal.enclosures?.name || "—"}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[animal.status]}`}
                        >
                          {STATUS_LABELS[animal.status]}
                        </span>
                      </td>
                      <td className="p-3">{DIET_LABELS[animal.diet_type]}</td>
                      <td className="p-3 whitespace-nowrap">
                        {animal.weight_kg} кг
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-3">
                          <Link
                            href={`/dashboard/animals/${animal.id}`}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            Відкрити
                          </Link>
                          <form
                            action={async () => {
                              "use server";
                              await deleteAnimalAction(animal.id);
                            }}
                          >
                            <button
                              type="submit"
                              className="text-red-600 hover:underline"
                            >
                              Видалити
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
