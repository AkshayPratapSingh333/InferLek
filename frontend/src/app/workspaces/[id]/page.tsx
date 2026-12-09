"use client";

import { useParams } from "next/navigation";
import { WorkspaceInstrument } from "@/components/workspace-instrument";

export default function WorkspaceByIdPage() {
  const params = useParams<{ id: string }>();
  return <WorkspaceInstrument initialWorkspaceId={params.id} />;
}
