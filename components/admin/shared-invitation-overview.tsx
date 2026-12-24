"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSharedInvitations } from "@/hooks/queries/use-shared-invitations";
import type { SharedInvitationParams } from "@/shared/contracts/shared-invitation";

export function SharedInvitationOverview(): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.sharedInvitations");
  const apiErrors: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");
  const params: SharedInvitationParams = { page: 1, pageSize: 1 };
  const query: ReturnType<typeof useSharedInvitations> = useSharedInvitations(params);

  const title: string = t("title");
  const retryLabel: string = t("retry");
  const anonymousHint: string = t("anonymousHint");
  const errorMessage: string | null = query.isError ? apiErrors(query.error.code) : null;
  const summaryLabel: string | null =
    query.data && !query.isError
      ? t("totals", {
          responses: query.data.summary.responseCount,
          guests: query.data.summary.guestCount,
        })
      : null;

  function handleRetry(): void {
    void query.refetch();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link href="/dashboard/shared-invitations" className="underline underline-offset-4">
            {title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isPending && <Skeleton className="h-8 w-64" />}
        {errorMessage && (
          <div role="alert" className="space-y-2">
            <p className="text-destructive">{errorMessage}</p>
            <Button variant="outline" onClick={handleRetry}>
              {retryLabel}
            </Button>
          </div>
        )}
        {summaryLabel && <p className="text-xl font-medium">{summaryLabel}</p>}
        <p className="text-sm text-muted-foreground">{anonymousHint}</p>
      </CardContent>
    </Card>
  );
}
