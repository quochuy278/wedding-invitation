import { redirect } from "next/navigation";
import type { ReactElement } from "react";
import {
  CreateInvitationTabs,
  type InvitationKind,
} from "@/components/admin/create-invitation-tabs";
import { getAdminSession } from "@/server/features/auth/auth.http";

export default async function CreateInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ addressId?: string | string[]; kind?: string | string[] }>;
}): Promise<ReactElement> {
  const session = await getAdminSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const initialAddressId = typeof query.addressId === "string" ? query.addressId : "";
  const initialKind: InvitationKind = query.kind === "shared" ? "shared" : "personal";
  return <CreateInvitationTabs initialAddressId={initialAddressId} initialKind={initialKind} />;
}
