"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type ReactElement, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAddresses } from "@/hooks/queries/use-addresses";
import { useSharedInvitations } from "@/hooks/queries/use-shared-invitations";
import type { AddressDto } from "@/shared/contracts/address";
import { invitationPaginationDefaults } from "@/shared/contracts/invitation";
import type {
  SharedInvitationListDto,
  SharedInvitationListItemDto,
  SharedInvitationParams,
} from "@/shared/contracts/shared-invitation";
import { formatLocalDateTime } from "@/shared/utils/date";
import { SharedInvitationPagination } from "./shared-invitation-pagination";

type SharedInvitationRowProps = { invitation: SharedInvitationListItemDto };

function SharedInvitationRow({ invitation }: SharedInvitationRowProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");

  const stateLabel: string = t(invitation.registrationState);
  const manageLabel: string = t("manage");
  const timeZone: string | undefined = invitation.address.eventTimeZone ?? undefined;
  const deadline: string = formatLocalDateTime(invitation.expiresAt, timeZone);
  const detailHref: string = `/dashboard/shared-invitations/${invitation.code}`;

  return (
    <TableRow>
      <TableCell className="max-w-xs whitespace-normal">
        <p className="font-medium">{invitation.address.name}</p>
        <p className="mt-1 text-xs text-muted-foreground">{invitation.address.addressText}</p>
      </TableCell>
      <TableCell>
        <Badge variant="secondary">{stateLabel}</Badge>
      </TableCell>
      <TableCell>{invitation.responseCount}</TableCell>
      <TableCell>{invitation.guestCount}</TableCell>
      <TableCell>{deadline}</TableCell>
      <TableCell>
        <Link href={detailHref} className="underline underline-offset-4">
          {manageLabel}
        </Link>
      </TableCell>
    </TableRow>
  );
}

export function SharedInvitationList(): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");
  const apiErrors: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");

  const [page, setPage] = useState<number>(1);
  const [addressId, setAddressId] = useState<string>("");

  const addresses: ReturnType<typeof useAddresses> = useAddresses();
  const params: SharedInvitationParams = {
    page,
    pageSize: invitationPaginationDefaults.pageSize,
    addressId: addressId || undefined,
  };
  const query: ReturnType<typeof useSharedInvitations> = useSharedInvitations(params);

  const invitations: SharedInvitationListDto | undefined = query.data;
  const showInvitations: boolean = Boolean(invitations) && !query.isError;
  const empty: boolean = invitations?.items.length === 0;
  const title: string = t("title");
  const description: string = t("description");
  const createLabel: string = t("create");
  const eventLabel: string = t("event");
  const allEventsLabel: string = t("allEvents");
  const refreshLabel: string = t("refresh");
  const stateLabel: string = t("state");
  const responseLabel: string = t("responses");
  const guestsLabel: string = t("guests");
  const deadlineLabel: string = t("deadline");
  const actionsLabel: string = t("actions");
  const emptyLabel: string = t("empty");
  const errorMessage: string | null = query.isError ? apiErrors(query.error.code) : null;
  const summaryLabel: string = invitations
    ? t("totals", {
        responses: invitations.summary.responseCount,
        guests: invitations.summary.guestCount,
      })
    : "";
  const createLink: ReactElement = <Link href="/dashboard/shared-invitations/new" />;

  function handleEventChange(event: ChangeEvent<HTMLSelectElement>): void {
    setAddressId(event.currentTarget.value);
    setPage(1);
  }
  function handleRefresh(): void {
    void query.refetch();
  }
  function renderEvent(address: AddressDto): ReactElement {
    return (
      <NativeSelectOption key={address.id} value={address.id}>
        {address.name}
      </NativeSelectOption>
    );
  }
  function renderInvitation(invitation: SharedInvitationListItemDto): ReactElement {
    return <SharedInvitationRow key={invitation.id} invitation={invitation} />;
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl">{title}</h1>
          <p className="mt-2 text-muted-foreground">{description}</p>
        </div>
        <Button nativeButton={false} render={createLink}>
          {createLabel}
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <label htmlFor="shared-event-filter" className="text-sm">
            {eventLabel}
          </label>
          <NativeSelect id="shared-event-filter" value={addressId} onChange={handleEventChange}>
            <NativeSelectOption value="">{allEventsLabel}</NativeSelectOption>
            {addresses.data?.items.map(renderEvent)}
          </NativeSelect>
        </div>
        <Button variant="outline" disabled={query.isFetching} onClick={handleRefresh}>
          {refreshLabel}
        </Button>
      </div>
      {query.isPending && <Skeleton className="h-60 w-full" />}
      {errorMessage && (
        <p role="alert" className="text-destructive">
          {errorMessage}
        </p>
      )}
      {invitations && showInvitations && (
        <>
          <p className="text-sm text-muted-foreground">{summaryLabel}</p>
          <Card>
            <CardContent className="overflow-x-auto pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{eventLabel}</TableHead>
                    <TableHead>{stateLabel}</TableHead>
                    <TableHead>{responseLabel}</TableHead>
                    <TableHead>{guestsLabel}</TableHead>
                    <TableHead>{deadlineLabel}</TableHead>
                    <TableHead>{actionsLabel}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>{invitations.items.map(renderInvitation)}</TableBody>
              </Table>
              {empty && <p className="py-8 text-center text-muted-foreground">{emptyLabel}</p>}
            </CardContent>
          </Card>
          <SharedInvitationPagination
            pagination={invitations.pagination}
            busy={query.isFetching}
            onPageChange={setPage}
          />
        </>
      )}
    </main>
  );
}
