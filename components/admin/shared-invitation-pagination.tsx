"use client";

import { useTranslations } from "next-intl";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import type { SharedInvitationPagination as InvitationPagination } from "@/shared/contracts/shared-invitation";

type SharedInvitationPaginationProps = {
  pagination: InvitationPagination;
  busy: boolean;
  onPageChange: (page: number) => void;
};

export function SharedInvitationPagination({
  pagination,
  busy,
  onPageChange,
}: SharedInvitationPaginationProps): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");

  const pageLabel: string = t("page", { current: pagination.page, total: pagination.totalPages });
  const previousLabel: string = t("previous");
  const nextLabel: string = t("next");
  const previousPage: number = pagination.page - 1;
  const nextPage: number = pagination.page + 1;
  const previousDisabled: boolean = busy || pagination.page <= 1;
  const nextDisabled: boolean = busy || pagination.page >= pagination.totalPages;

  function handlePrevious(): void {
    onPageChange(previousPage);
  }
  function handleNext(): void {
    onPageChange(nextPage);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm">{pageLabel}</p>
      <div className="flex gap-2">
        <Button variant="outline" disabled={previousDisabled} onClick={handlePrevious}>
          {previousLabel}
        </Button>
        <Button variant="outline" disabled={nextDisabled} onClick={handleNext}>
          {nextLabel}
        </Button>
      </div>
    </div>
  );
}
