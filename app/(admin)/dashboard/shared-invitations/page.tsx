import { redirect } from "next/navigation";

export default function SharedInvitationListPage(): never {
  redirect("/dashboard/invitations");
}
