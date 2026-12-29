"use client";

import { useTranslations } from "next-intl";
import type { ReactElement } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PersonalInvitationSharing } from "./personal-invitation-sharing";

type PersonalInvitationShareDialogProps = {
  code: string;
  guestName: string;
  triggerId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function PersonalInvitationShareDialog({
  code,
  guestName,
  triggerId,
  open,
  onOpenChange,
}: PersonalInvitationShareDialogProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.personalSharing");

  const title: string = t("dialogTitle", { name: guestName });
  const description: string = t("hint");

  function getFinalFocus(): HTMLElement | null {
    return document.getElementById(triggerId);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        finalFocus={getFinalFocus}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 text-xl wrap-anywhere text-wedding-wine">
            {title}
          </DialogTitle>
          <DialogDescription className="text-base">{description}</DialogDescription>
        </DialogHeader>
        <PersonalInvitationSharing key={code} code={code} />
      </DialogContent>
    </Dialog>
  );
}
