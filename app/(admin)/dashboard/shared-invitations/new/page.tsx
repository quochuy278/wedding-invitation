import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";
import { SharedInvitationForm } from "@/components/admin/shared-invitation-form";

export default async function CreateSharedInvitationPage(): Promise<ReactElement> {
  const t: Awaited<ReturnType<typeof getTranslations>> =
    await getTranslations("Admin.sharedInvitations");
  const title: string = t("create");
  const hint: string = t("createHint");
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6">
      <h1 className="font-heading text-3xl">{title}</h1>
      <p className="text-muted-foreground">{hint}</p>
      <SharedInvitationForm />
    </main>
  );
}
