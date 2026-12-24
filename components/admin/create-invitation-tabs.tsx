"use client";

import { useTranslations } from "next-intl";
import { type ReactElement, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CreateInvitationForm } from "./create-invitation-form";
import { SharedInvitationForm } from "./shared-invitation-form";

export type InvitationKind = "personal" | "shared";
type CreateInvitationTabsProps = { initialAddressId: string; initialKind: InvitationKind };

export function CreateInvitationTabs({
  initialAddressId,
  initialKind,
}: CreateInvitationTabsProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.createInvitation");
  const sharedT: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");
  const [kind, setKind] = useState<InvitationKind>(initialKind);

  const title: string = t("title");
  const tabsLabel: string = t("tabsLabel");
  const personalLabel: string = t("personalTab");
  const sharedLabel: string = t("sharedTab");
  const sharedHint: string = sharedT("createHint");

  // Both panels stay mounted so switching tabs keeps what was already typed.
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6">
      <h1 className="font-heading text-3xl text-wedding-wine">{title}</h1>
      <Tabs value={kind} onValueChange={setKind} className="gap-6">
        <TabsList aria-label={tabsLabel} className="h-12! w-full sm:w-96">
          <TabsTrigger value="personal" className="text-base">
            {personalLabel}
          </TabsTrigger>
          <TabsTrigger value="shared" className="text-base">
            {sharedLabel}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="personal" keepMounted>
          <CreateInvitationForm initialAddressId={initialAddressId} />
        </TabsContent>
        <TabsContent value="shared" keepMounted className="max-w-3xl space-y-6">
          <p className="text-base text-muted-foreground">{sharedHint}</p>
          <SharedInvitationForm />
        </TabsContent>
      </Tabs>
    </main>
  );
}
