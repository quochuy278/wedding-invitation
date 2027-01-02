import { redirect } from "next/navigation";
import type { ReactElement } from "react";
import { InvitationMessageList } from "@/components/admin/invitation-message-list";
import { getAdminSession } from "@/server/features/auth/auth.http";

export default async function SendInvitationsPage(): Promise<ReactElement> {
  const session = await getAdminSession();
  if (!session) redirect("/login");
  return <InvitationMessageList />;
}
