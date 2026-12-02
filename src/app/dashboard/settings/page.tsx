import { getSystemSettings } from "@/server/services/settings";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const settings = await getSystemSettings();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Налаштування системи
        </h1>
        <p className="text-muted-foreground text-sm">
          Локація закладу та операційні пороги для дашборду і ШІ-аналітики
        </p>
      </div>

      <SettingsForm settings={settings} />
    </div>
  );
}
