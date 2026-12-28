"use client";

import { useTranslations } from "next-intl";
import { type ReactElement, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSharedInvitationResponses } from "@/hooks/queries/use-shared-invitations";
import { invitationPaginationDefaults } from "@/shared/contracts/invitation";
import type {
  AnonymousResponseDto,
  AnonymousResponseListDto,
  SharedInvitationParams,
} from "@/shared/contracts/shared-invitation";
import { formatLocalDateTime } from "@/shared/utils/date";
import { SharedInvitationPagination } from "./shared-invitation-pagination";

type SharedInvitationResponsesProps = { code: string; timeZone: string };
type SharedResponseRowProps = { response: AnonymousResponseDto; timeZone: string };

function SharedResponseRow({ response, timeZone }: SharedResponseRowProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");

  const createdAt: string = formatLocalDateTime(response.createdAt, timeZone);
  const updatedAt: string = formatLocalDateTime(response.updatedAt, timeZone);
  const fullName: string = response.fullName ?? t("missingName");
  const phoneNumber: string = response.phoneNumber ?? "—";
  const email: string = response.email ?? "—";

  return (
    <TableRow>
      <TableCell className="min-w-40 max-w-64 whitespace-normal wrap-anywhere">
        {fullName}
      </TableCell>
      <TableCell>{response.guestCount}</TableCell>
      <TableCell>{phoneNumber}</TableCell>
      <TableCell className="min-w-40 max-w-64 whitespace-normal wrap-anywhere">{email}</TableCell>
      <TableCell>{createdAt}</TableCell>
      <TableCell>{updatedAt}</TableCell>
    </TableRow>
  );
}

export function SharedInvitationResponses({
  code,
  timeZone,
}: SharedInvitationResponsesProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");
  const apiErrors: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");

  const [page, setPage] = useState<number>(1);

  const params: SharedInvitationParams = { page, pageSize: invitationPaginationDefaults.pageSize };
  const query: ReturnType<typeof useSharedInvitationResponses> = useSharedInvitationResponses(
    code,
    params,
  );

  const registrations: AnonymousResponseListDto | undefined = query.data;
  const showRegistrations: boolean = Boolean(registrations) && !query.isError;
  const noResponses: boolean = registrations?.items.length === 0;
  const title: string = t("registrations");
  const registrationsHint: string = t("registrationsHint");
  const refreshLabel: string = t("refresh");
  const representativeLabel: string = t("representative");
  const guestsLabel: string = t("guests");
  const phoneNumberLabel: string = t("phoneNumber");
  const emailLabel: string = t("email");
  const createdLabel: string = t("createdAt");
  const updatedLabel: string = t("updatedAt");
  const emptyLabel: string = t("noResponses");
  const errorMessage: string | null = query.isError ? apiErrors(query.error.code) : null;
  const summaryLabel: string = registrations
    ? t("totals", {
        responses: registrations.summary.responseCount,
        guests: registrations.summary.guestCount,
      })
    : "";

  function handleRefresh(): void {
    void query.refetch();
  }
  function renderResponse(response: AnonymousResponseDto): ReactElement {
    return <SharedResponseRow key={response.id} response={response} timeZone={timeZone} />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{registrationsHint}</p>
        <Button variant="outline" disabled={query.isFetching} onClick={handleRefresh}>
          {refreshLabel}
        </Button>
        {query.isPending && <Skeleton className="h-40 w-full" />}
        {errorMessage && (
          <p role="alert" className="text-destructive">
            {errorMessage}
          </p>
        )}
        {registrations && showRegistrations && (
          <>
            <p className="font-medium">{summaryLabel}</p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{representativeLabel}</TableHead>
                    <TableHead>{guestsLabel}</TableHead>
                    <TableHead>{phoneNumberLabel}</TableHead>
                    <TableHead>{emailLabel}</TableHead>
                    <TableHead>{createdLabel}</TableHead>
                    <TableHead>{updatedLabel}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>{registrations.items.map(renderResponse)}</TableBody>
              </Table>
            </div>
            {noResponses && <p className="py-4 text-muted-foreground">{emptyLabel}</p>}
            <SharedInvitationPagination
              pagination={registrations.pagination}
              busy={query.isFetching}
              onPageChange={setPage}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
