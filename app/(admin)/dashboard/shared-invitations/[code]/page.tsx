import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { SharedInvitationDetail } from "@/components/admin/shared-invitation-detail";
import { isInvitationCode, normalizeInvitationCode } from "@/shared/utils/invitation-code";

type SharedInvitationDetailPageProps = { params: Promise<{ code: string }> };

export default async function SharedInvitationDetailPage({
  params,
}: SharedInvitationDetailPageProps): Promise<ReactElement> {
  const { code }: { code: string } = await params;
  const normalizedCode: string = normalizeInvitationCode(code);
  const validCode: boolean = isInvitationCode(normalizedCode);
  if (!validCode) notFound();
  return <SharedInvitationDetail code={normalizedCode} />;
}
