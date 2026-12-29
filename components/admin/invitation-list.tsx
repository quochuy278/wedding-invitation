"use client";

import {
  CheckCircle2Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Clock3Icon,
  EllipsisIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  Share2Icon,
  UsersIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type ReactElement, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useInvitations,
  useResendInvitationEmail,
  useUpdateInvitationManagement,
} from "@/hooks/queries/use-invitations";
import { useSharedInvitations } from "@/hooks/queries/use-shared-invitations";
import {
  type InvitationListItemDto,
  type InvitationListParams,
  invitationPaginationDefaults,
} from "@/shared/contracts/invitation";
import { formatLocalDate } from "@/shared/utils/date";
import { type InvitationFilters, InvitationFiltersDialog } from "./invitation-filters-dialog";
import { InvitationNoteDialog } from "./invitation-note-dialog";
import { InvitationWishDialog } from "./invitation-wish-dialog";
import { PersonalInvitationShareDialog } from "./personal-invitation-share-dialog";
import { SharedInvitationRow } from "./shared-invitation-row";

const pageSizeOptions = [5, 10, invitationPaginationDefaults.pageSize, 50] as const;
const loadingRowKeys = Array.from({ length: 5 }, (_, index) => `loading-row-${index}`);
const columnKeys = [
  "guest",
  "guestEmail",
  "code",
  "address",
  "status",
  "guestCount",
  "updatedAt",
  "emailStatus",
  "note",
  "actions",
] as const;

type GuestDialogSelection = {
  code: string;
  guestName: string;
  triggerId: string;
  open: boolean;
};

type NoteDialogSelection = Pick<InvitationListItemDto, "code" | "guestName" | "adminNote"> & {
  open: boolean;
  revision: number;
  finalFocus: () => HTMLElement | null;
};

function visiblePageNumbers(page: number, totalPages: number): number[] {
  const shouldShowAllPages: boolean = totalPages <= 7;
  if (shouldShowAllPages) {
    const allPages: number[] = Array.from({ length: totalPages }, (_, index) => index + 1);
    return allPages;
  }
  const start: number = Math.max(2, Math.min(page - 1, totalPages - 3));
  const end: number = Math.min(totalPages - 1, Math.max(page + 1, 4));
  return [1, ...Array.from({ length: end - start + 1 }, (_, index) => start + index), totalPages];
}

export function InvitationList(): ReactElement {
  const t = useTranslations("Admin.invitations");
  const wishesT = useTranslations("Admin.wishes");
  const sharedT = useTranslations("Admin.sharedInvitations");
  const sharingT = useTranslations("Admin.personalSharing");
  const errorT = useTranslations("ApiErrors");
  const paginationT = useTranslations("Ui.pagination");
  const [page, setPage] = useState<number>(invitationPaginationDefaults.page);
  const [pageSize, setPageSize] = useState<number>(invitationPaginationDefaults.pageSize);
  const [filters, setFilters] = useState<InvitationFilters>({});
  const [wishDialog, setWishDialog] = useState<GuestDialogSelection | null>(null);
  const [shareDialog, setShareDialog] = useState<GuestDialogSelection | null>(null);
  const [noteDialog, setNoteDialog] = useState<NoteDialogSelection | null>(null);
  const { timeZone, kind, ...listFilters } = filters;
  const queryParams: InvitationListParams = {
    ...listFilters,
    page,
    pageSize,
  };
  const { data, error, isPending, isFetching, isError, refetch } = useInvitations(
    queryParams,
    timeZone,
  );
  // One shared link per venue, so a single page holds them all.
  const shared = useSharedInvitations({
    page: 1,
    pageSize: invitationPaginationDefaults.maxPageSize,
    addressId: filters.addressId,
  });
  const resendEmail = useResendInvitationEmail();
  const management = useUpdateInvitationManagement();
  const hasFilters: boolean = Boolean(
    kind ||
      filters.addressId ||
      filters.status ||
      timeZone ||
      (filters.category && filters.category !== "real"),
  );
  const emptyMessage: string = hasFilters ? t("emptyFiltered") : t("empty");
  const busy: boolean = isFetching;
  const sharedOnly: boolean = kind === "shared";
  const currentPage: number = data?.pagination.page ?? page;
  const totalPages: number = data?.pagination.totalPages ?? 1;
  const totalItems: number = data?.pagination.totalItems ?? 0;
  const pageNumbers: number[] = visiblePageNumbers(currentPage, totalPages);
  const showPagination: boolean = data !== undefined && !sharedOnly;
  const shouldNormalizePage: boolean =
    data !== undefined && !isError && !isFetching && currentPage !== page;
  const shouldShowError: boolean = isError && error !== null;
  const errorMessage: string = error ? errorT(error.code) : "";
  // Shared links have no RSVP status, update date or test/void state to match these filters.
  const statusFiltered: boolean = Boolean(filters.status || timeZone);
  const categoryIncludesShared: boolean =
    !filters.category || filters.category === "real" || filters.category === "all";
  const showShared: boolean =
    kind !== "personal" && !statusFiltered && categoryIncludesShared && currentPage === 1;
  const sharedItems = showShared && !shared.isError ? (shared.data?.items ?? []) : [];
  const personalItems = sharedOnly ? [] : (data?.items ?? []);
  const isListPending: boolean = sharedOnly ? shared.isPending : isPending;
  const isListEmpty: boolean = sharedItems.length === 0 && personalItems.length === 0;
  const showSharedError: boolean = showShared && shared.isError;
  const previousPage: number = Math.max(1, currentPage - 1);
  const nextPage: number = Math.min(totalPages, currentPage + 1);
  const isPreviousPageDisabled: boolean = busy || currentPage === 1;
  const isNextPageDisabled: boolean = busy || currentPage === totalPages;
  const previousPageLabel: string = paginationT("previous");
  const nextPageLabel: string = paginationT("next");
  const previousPageAriaLabel: string = paginationT("goToPrevious");
  const nextPageAriaLabel: string = paginationT("goToNext");
  const rangeFrom: number = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeTo: number = Math.min(currentPage * pageSize, totalItems);
  const rangeValues = { from: rangeFrom, to: rangeTo, total: totalItems };
  const rangeLabel: string = t("range", rangeValues);

  useEffect(() => {
    if (!shouldNormalizePage) return;

    setPage(currentPage);
  }, [currentPage, shouldNormalizePage]);

  function changePage(targetPage: number): void {
    const isCurrentPage: boolean = targetPage === currentPage;
    const isPageOutOfRange: boolean = targetPage < 1 || targetPage > totalPages;
    const shouldBlockPageChange: boolean = busy || isCurrentPage || isPageOutOfRange;
    if (shouldBlockPageChange) return;

    setPage(targetPage);
  }

  function handlePreviousPageClick(): void {
    changePage(previousPage);
  }

  function handleNextPageClick(): void {
    changePage(nextPage);
  }

  function handlePageSizeChange(event: ChangeEvent<HTMLSelectElement>): void {
    const selectedPageSize: number = Number(event.currentTarget.value);
    setPageSize(selectedPageSize);
    setPage(invitationPaginationDefaults.page);
  }

  function handleApplyFilters(nextFilters: InvitationFilters): void {
    setFilters(nextFilters);
    setPage(invitationPaginationDefaults.page);
  }

  function handleRetryShared(): void {
    void shared.refetch();
  }

  function handleRetry(): void {
    void refetch();
  }

  function handleWishDialogOpenChange(open: boolean): void {
    setWishDialog((selection) => selection && { ...selection, open });
  }

  function handleShareDialogOpenChange(open: boolean): void {
    setShareDialog((selection) => selection && { ...selection, open });
  }

  function handleNoteDialogOpenChange(open: boolean): void {
    setNoteDialog((selection) => selection && { ...selection, open });
  }

  function renderStatus(status: string): ReactElement {
    if (status === "attended") {
      return <Badge className="bg-sky-100 text-sky-800">{t("attended")}</Badge>;
    }
    const isAccepted: boolean = status === "accepted";
    const isPending: boolean = status === "pending";
    const isDeclined: boolean = status === "declined";
    const statusLabel: string = isDeclined ? t("declined") : status;
    if (isAccepted) {
      return <Badge className="bg-emerald-100 text-emerald-800">{t("accepted")}</Badge>;
    }
    if (isPending) return <Badge variant="secondary">{t("pending")}</Badge>;
    return <Badge variant="outline">{statusLabel}</Badge>;
  }

  const summary = isError ? undefined : data?.summary;
  const summaryValues = summary && {
    ...summary,
    totalInvitations: summary.totalInvitations + summary.shared.invitationCount,
    acceptedGuests: summary.acceptedGuests + summary.shared.guestCount,
  };
  const personalHint: string = t("personalHint");
  // The server leaves shared links out of a status or date filtered summary.
  const showSplit: boolean = summary !== undefined && !statusFiltered;
  const summaryHints = {
    totalInvitations: showSplit
      ? t("sourceSplit", {
          personal: summary?.totalInvitations ?? 0,
          shared: summary?.shared.invitationCount ?? 0,
        })
      : personalHint,
    acceptedInvitations: personalHint,
    acceptedGuests: showSplit
      ? t("guestSplit", {
          personal: summary?.acceptedGuests ?? 0,
          shared: summary?.shared.guestCount ?? 0,
        })
      : personalHint,
    pendingInvitations: personalHint,
  };

  const summaryCards = [
    { key: "totalInvitations", icon: ListChecksIcon, iconClass: "text-muted-foreground" },
    { key: "acceptedInvitations", icon: CheckCircle2Icon, iconClass: "text-emerald-700" },
    { key: "acceptedGuests", icon: UsersIcon, iconClass: "text-muted-foreground" },
    { key: "pendingInvitations", icon: Clock3Icon, iconClass: "text-amber-700" },
  ] as const;

  function renderSummaryCard({
    key,
    icon: Icon,
    iconClass,
  }: (typeof summaryCards)[number]): ReactElement {
    const title: string = t(key);
    const iconClassName: string = `size-4 ${iconClass}`;
    const summaryValue: number | string = summaryValues?.[key] ?? "—";
    const content: ReactElement = isPending ? (
      <Skeleton className="h-9 w-16" />
    ) : (
      <>
        <p className="text-3xl font-semibold">{summaryValue}</p>
        <p className="mt-1 text-sm text-muted-foreground">{summaryHints[key]}</p>
      </>
    );

    return (
      <Card key={key}>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
          <Icon className={iconClassName} />
        </CardHeader>
        <CardContent>{content}</CardContent>
      </Card>
    );
  }

  function renderInvitation(invitation: InvitationListItemDto): ReactElement {
    const phoneNumber: string = invitation.phoneNumber ?? "—";
    const email: string = invitation.email ?? "—";
    const hasEmail: boolean = invitation.email !== null;
    const statusBadge: ReactElement = renderStatus(invitation.status);
    const updatedAt: string = formatLocalDate(invitation.updatedAt, timeZone);
    const emailStatus = invitation.emailStatus ?? "untracked";
    const resendDisabled = !invitation.canResendEmail || resendEmail.isPending;
    const resendFailed = resendEmail.isError && resendEmail.variables === invitation.code;
    const triggerId: string = `invitation-actions-${invitation.id}`;
    const shareTriggerId: string = `invitation-share-${invitation.id}`;
    const shareActionLabel: string = sharingT("openFor", { name: invitation.guestName });
    const noteTriggerId: string = `invitation-note-${invitation.id}`;
    const actionLabel: string = t("actionsFor", { name: invitation.guestName });
    const viewWishesLabel: string = wishesT("viewFor", { name: invitation.guestName });
    const noteActionLabel: string = invitation.adminNote ? t("note.edit") : t("note.add");

    function openNoteDialog(sourceId: string): void {
      setNoteDialog((previous) => ({
        code: invitation.code,
        guestName: invitation.guestName,
        adminNote: invitation.adminNote,
        open: true,
        revision: (previous?.revision ?? 0) + 1,
        finalFocus: () => document.getElementById(sourceId) ?? document.getElementById(triggerId),
      }));
    }

    function handleShare(): void {
      setShareDialog({
        code: invitation.code,
        guestName: invitation.guestName,
        triggerId: shareTriggerId,
        open: true,
      });
    }

    function handleViewWishes(): void {
      setWishDialog({
        code: invitation.code,
        guestName: invitation.guestName,
        triggerId,
        open: true,
      });
    }

    function handleResendEmail(): void {
      const mayHaveBeenSent =
        emailStatus === "untracked" ||
        emailStatus === "unconfirmed" ||
        emailStatus === "accepted" ||
        emailStatus === "delivered";
      if (mayHaveBeenSent && !window.confirm(t("email.confirmResend"))) return;
      resendEmail.mutate(invitation.code);
    }

    function handleToggleTest(): void {
      if (invitation.isTest && !window.confirm(t("management.confirmReal"))) return;
      management.mutate({ code: invitation.code, input: { isTest: !invitation.isTest } });
    }

    function handleVoid(): void {
      if (!window.confirm(t("management.confirmVoid", { name: invitation.guestName }))) return;
      management.mutate({ code: invitation.code, input: { void: true } });
    }

    return (
      <TableRow key={invitation.id}>
        <TableCell className="min-w-44 max-w-64 whitespace-normal wrap-anywhere">
          <p className="font-medium">{invitation.guestName}</p>
          <p className="text-xs text-muted-foreground">{phoneNumber}</p>
          {invitation.canShare && (
            <Button
              id={shareTriggerId}
              type="button"
              variant="outline"
              aria-label={shareActionLabel}
              onClick={handleShare}
              className="mt-2 h-11 px-3 text-base"
            >
              <Share2Icon aria-hidden="true" />
              {sharingT("open")}
            </Button>
          )}
        </TableCell>
        <TableCell className="min-w-52 max-w-64 whitespace-normal wrap-anywhere">{email}</TableCell>
        <TableCell>
          <span className="font-mono text-xs">{invitation.code}</span>
        </TableCell>
        <TableCell className="min-w-36 max-w-56 whitespace-normal wrap-anywhere">
          {invitation.address.name}
        </TableCell>
        <TableCell>
          <div className="flex flex-wrap gap-1">
            {statusBadge}
            {invitation.isTest && <Badge variant="outline">{t("management.test")}</Badge>}
            {invitation.voidedAt && <Badge variant="destructive">{t("management.voided")}</Badge>}
          </div>
        </TableCell>
        <TableCell className="text-center">{invitation.guestCount}</TableCell>
        <TableCell className="text-muted-foreground">{updatedAt}</TableCell>
        <TableCell className="max-w-48 whitespace-normal">
          {hasEmail ? (
            <Badge
              className="h-auto whitespace-normal"
              variant={
                emailStatus === "failed" || emailStatus === "bounced" ? "destructive" : "outline"
              }
            >
              {t(`email.${emailStatus}`)}
            </Badge>
          ) : (
            <span className="text-muted-foreground">{t("email.notSent")}</span>
          )}
          {invitation.emailError === "configuration" && (
            <p className="mt-1 text-xs text-muted-foreground">{t("email.configuration")}</p>
          )}
          {resendFailed && (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {t("email.retryError")}
            </p>
          )}
        </TableCell>
        <TableCell className="min-w-36 max-w-56 whitespace-normal wrap-anywhere">
          {invitation.adminNote ? (
            <HoverCard>
              <HoverCardTrigger
                id={noteTriggerId}
                render={
                  <button
                    type="button"
                    className="line-clamp-2 cursor-pointer rounded-sm text-left whitespace-pre-line wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => openNoteDialog(noteTriggerId)}
                  />
                }
              >
                {invitation.adminNote}
              </HoverCardTrigger>
              <HoverCardContent
                align="start"
                className="max-h-[50dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto whitespace-pre-wrap wrap-anywhere"
              >
                {invitation.adminNote}
              </HoverCardContent>
            </HoverCard>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </TableCell>
        <TableCell className="text-right">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              id={triggerId}
              aria-label={actionLabel}
              render={<Button variant="ghost" size="icon-sm" />}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-max">
              <DropdownMenuItem aria-label={viewWishesLabel} onClick={handleViewWishes}>
                {wishesT("view")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openNoteDialog(triggerId)}>
                {noteActionLabel}
              </DropdownMenuItem>
              {hasEmail && (
                <DropdownMenuItem disabled={resendDisabled} onClick={handleResendEmail}>
                  {t("email.resend")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={Boolean(invitation.voidedAt) || management.isPending}
                onClick={handleToggleTest}
              >
                {t(invitation.isTest ? "management.markReal" : "management.markTest")}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                disabled={Boolean(invitation.voidedAt) || management.isPending}
                onClick={handleVoid}
              >
                {t("management.void")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
    );
  }

  function renderPageNumber(pageNumber: number, index: number): ReactElement {
    const shouldShowEllipsis: boolean = index > 0 && pageNumber - pageNumbers[index - 1] > 1;
    const isActive: boolean = pageNumber === currentPage;
    const variant: "outline" | "ghost" = isActive ? "outline" : "ghost";
    const ariaCurrent: "page" | undefined = isActive ? "page" : undefined;

    function handlePageClick(): void {
      changePage(pageNumber);
    }

    return (
      <PaginationItem key={pageNumber} className="flex items-center">
        {shouldShowEllipsis && <PaginationEllipsis />}
        <Button
          type="button"
          size="icon"
          variant={variant}
          aria-current={ariaCurrent}
          disabled={busy}
          onClick={handlePageClick}
        >
          {pageNumber}
        </Button>
      </PaginationItem>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8" aria-busy={busy}>
      <div>
        <h1 className="font-heading text-3xl text-wedding-wine">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{t("description")}</p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(renderSummaryCard)}
      </section>
      <p className="text-sm text-muted-foreground">{t("management.summaryHint")}</p>
      {management.isError && (
        <p role="alert" className="text-sm text-destructive">
          {errorT(management.error.code)}
        </p>
      )}
      {management.isSuccess && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("management.saved")}
        </p>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3">
          <CardTitle>{t("tableTitle")}</CardTitle>
          <span role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
            {busy && (
              <>
                <LoaderCircleIcon className="size-4 animate-spin" />
                {t("loading")}
              </>
            )}
          </span>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <InvitationFiltersDialog filters={filters} onApply={handleApplyFilters} />
            <div
              hidden={sharedOnly}
              className="flex items-center gap-2 text-sm text-muted-foreground [&[hidden]]:hidden"
            >
              <label htmlFor="invitation-page-size">{t("rowsPerPage")}</label>
              <NativeSelect
                id="invitation-page-size"
                value={pageSize}
                onChange={handlePageSizeChange}
              >
                {pageSizeOptions.map((option) => (
                  <NativeSelectOption key={option} value={option}>
                    {option}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          {showSharedError && (
            <div role="alert" className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-destructive">{sharedT("rowError")}</p>
              <Button
                type="button"
                variant="outline"
                onClick={handleRetryShared}
                disabled={shared.isFetching}
              >
                {t("retry")}
              </Button>
            </div>
          )}
          {shouldShowError && !sharedOnly ? (
            <div role="alert" className="flex flex-col items-center gap-4 py-10 text-center">
              <p className="text-sm text-destructive">{errorMessage}</p>
              <Button onClick={handleRetry} disabled={isFetching} variant="outline">
                {t("retry")}
              </Button>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("guest")}</TableHead>
                    <TableHead>{t("guestEmail")}</TableHead>
                    <TableHead>{t("code")}</TableHead>
                    <TableHead>{t("address")}</TableHead>
                    <TableHead>{t("status")}</TableHead>
                    <TableHead className="text-center">{t("guestCount")}</TableHead>
                    <TableHead>{t("updatedAt")}</TableHead>
                    <TableHead>{t("email.title")}</TableHead>
                    <TableHead>{t("note.title")}</TableHead>
                    <TableHead className="text-right">{t("actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isListPending ? (
                    loadingRowKeys.map((rowKey) => (
                      <TableRow key={rowKey}>
                        {columnKeys.map((columnKey) => (
                          <TableCell key={columnKey}>
                            <Skeleton className="h-5 w-full min-w-16" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  ) : isListEmpty ? (
                    <TableRow>
                      <TableCell
                        colSpan={columnKeys.length}
                        className="py-12 text-center text-muted-foreground"
                      >
                        {emptyMessage}
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {sharedItems.map((invitation) => (
                        <SharedInvitationRow key={invitation.id} invitation={invitation} />
                      ))}
                      {personalItems.map(renderInvitation)}
                    </>
                  )}
                </TableBody>
              </Table>

              {showPagination && (
                <div className="flex flex-col items-center justify-between gap-4 border-t pt-5 sm:flex-row">
                  <p className="text-sm text-muted-foreground">{rangeLabel}</p>
                  <Pagination className="mx-0 w-auto">
                    <PaginationContent>
                      <PaginationItem>
                        <Button
                          type="button"
                          variant="ghost"
                          className="pl-1.5!"
                          aria-label={previousPageAriaLabel}
                          disabled={isPreviousPageDisabled}
                          onClick={handlePreviousPageClick}
                        >
                          <ChevronLeftIcon data-icon="inline-start" />
                          <span className="hidden sm:block">{previousPageLabel}</span>
                        </Button>
                      </PaginationItem>
                      {pageNumbers.map(renderPageNumber)}
                      <PaginationItem>
                        <Button
                          type="button"
                          variant="ghost"
                          className="pr-1.5!"
                          aria-label={nextPageAriaLabel}
                          disabled={isNextPageDisabled}
                          onClick={handleNextPageClick}
                        >
                          <span className="hidden sm:block">{nextPageLabel}</span>
                          <ChevronRightIcon data-icon="inline-end" />
                        </Button>
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
      {wishDialog && (
        <InvitationWishDialog
          code={wishDialog.code}
          guestName={wishDialog.guestName}
          triggerId={wishDialog.triggerId}
          open={wishDialog.open}
          onOpenChange={handleWishDialogOpenChange}
        />
      )}
      {shareDialog && (
        <PersonalInvitationShareDialog
          code={shareDialog.code}
          guestName={shareDialog.guestName}
          triggerId={shareDialog.triggerId}
          open={shareDialog.open}
          onOpenChange={handleShareDialogOpenChange}
        />
      )}
      {noteDialog && (
        <InvitationNoteDialog
          key={noteDialog.revision}
          code={noteDialog.code}
          guestName={noteDialog.guestName}
          adminNote={noteDialog.adminNote}
          open={noteDialog.open}
          onOpenChange={handleNoteDialogOpenChange}
          finalFocus={noteDialog.finalFocus}
        />
      )}
    </main>
  );
}
