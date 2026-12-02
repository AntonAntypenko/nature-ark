import { notFound } from "next/navigation";
import { getAuditRunById } from "@/server/services/ai-analytics";
import { AuditDetailBoard } from "./audit-detail-board";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function AuditDetailPage({ params }: Props) {
  const { id } = await params;
  const result = await getAuditRunById(id);

  if (!result) {
    notFound();
  }

  return (
    <div className="p-6">
      <AuditDetailBoard
        run={result.run}
        recommendations={result.recommendations}
      />
    </div>
  );
}
