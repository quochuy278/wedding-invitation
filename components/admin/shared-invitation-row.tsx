"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import type { SharedInvitationListItemDto } from "@/shared/contracts/shared-invitation";

type SharedInvitationRowProps = { invitation: SharedInvitationListItemDto };

// Cells follow the invitation list columns. The manage button shares the guest and email columns,
// because the actions column can sit outside the visible part of the scrolling table.
export function SharedInvitationRow({ invitation }: SharedInvitationRowProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");
  const listT: ReturnType<typeof useTranslations> = useTranslations("Admin.invitations");

  const badgeLabel: string = listT("sharedBadge");
  const responsesLabel: string = t("responsesFor", { count: invitation.responseCount });
  const stateLabel: string = t(invitation.registrationState);
  const manageLabel: string = t("manage");
  const manageAriaLabel: string = t("manageFor", { name: invitation.address.name });
  const detailHref: string = `/dashboard/shared-invitations/${invitation.code}`;
  const manageLink: ReactElement = <Link href={detailHref} aria-label={manageAriaLabel} />;
  const notApplicable: ReactElement = <span className="text-muted-foreground">—</span>;

  return (
    <TableRow className="bg-muted/40">
      <TableCell colSpan={2}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <Badge>{badgeLabel}</Badge>
            <p className="mt-1 text-muted-foreground">{responsesLabel}</p>
          </div>
          <Button nativeButton={false} render={manageLink} variant="outline">
            {manageLabel}
          </Button>
        </div>
      </TableCell>
      <TableCell>
        <span className="font-mono text-xs">{invitation.code}</span>
      </TableCell>
      <TableCell className="min-w-36 max-w-56 whitespace-normal wrap-anywhere">
        {invitation.address.name}
      </TableCell>
      <TableCell>
        <Badge variant="secondary">{stateLabel}</Badge>
      </TableCell>
      <TableCell className="text-center">{invitation.guestCount}</TableCell>
      <TableCell>{notApplicable}</TableCell>
      <TableCell>{notApplicable}</TableCell>
      <TableCell>{notApplicable}</TableCell>
      <TableCell className="text-right">{notApplicable}</TableCell>
    </TableRow>
  );
}
