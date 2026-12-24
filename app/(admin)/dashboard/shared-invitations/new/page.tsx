import { redirect } from "next/navigation";

export default function CreateSharedInvitationPage(): never {
  redirect("/dashboard/invitations/new?kind=shared");
}
