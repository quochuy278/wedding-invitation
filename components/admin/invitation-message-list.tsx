"use client";

import { useTranslations } from "next-intl";
import { type ChangeEvent, type ReactElement, useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useInvitationMessages } from "@/hooks/queries/use-invitations";
import type { InvitationMessageDto } from "@/shared/contracts/invitation";
import { normalizeSearchText } from "@/shared/utils/search";
import { InvitationMessageCard } from "./invitation-message-card";

type MessageTab = "unsent" | "sent";

const loadingCardKeys: string[] = Array.from({ length: 4 }, (_, index) => `loading-card-${index}`);

function compareLatestSent(first: InvitationMessageDto, second: InvitationMessageDto): number {
  const firstSentAt: string = first.sentAt ?? "";
  const secondSentAt: string = second.sentAt ?? "";
  return secondSentAt.localeCompare(firstSentAt);
}

function renderMessageCard(invitation: InvitationMessageDto): ReactElement {
  return <InvitationMessageCard key={invitation.code} invitation={invitation} />;
}

function renderLoadingCard(key: string): ReactElement {
  return <Skeleton key={key} className="h-44 rounded-xl" />;
}

export function InvitationMessageList(): ReactElement {
  const t: ReturnType<typeof useTranslations> = useTranslations("Admin.invitationMessages");
  const errorT: ReturnType<typeof useTranslations> = useTranslations("ApiErrors");
  const { data, error, isPending, refetch } = useInvitationMessages();

  const [tab, setTab] = useState<MessageTab>("unsent");
  const [search, setSearch] = useState<string>("");

  const deferredSearch: string = useDeferredValue(search);
  const searchText: string = normalizeSearchText(deferredSearch);
  const invitations: InvitationMessageDto[] = data?.items ?? [];
  const matches: InvitationMessageDto[] = invitations.filter(
    (invitation: InvitationMessageDto): boolean => {
      const guestText: string = normalizeSearchText(invitation.guestName);
      return guestText.includes(searchText);
    },
  );
  const unsent: InvitationMessageDto[] = matches.filter(
    (invitation: InvitationMessageDto): boolean => invitation.sentAt === null,
  );
  const sent: InvitationMessageDto[] = matches
    .filter((invitation: InvitationMessageDto): boolean => invitation.sentAt !== null)
    .sort(compareLatestSent);

  const title: string = t("title");
  const searchLabel: string = t("search");
  const tabsLabel: string = t("tabsLabel");
  const unsentLabel: string = t("unsent", { count: unsent.length });
  const sentLabel: string = t("sent", { count: sent.length });
  const loadingLabel: string = t("loading");
  const retryLabel: string = t("retry");
  const emptyLabel: string = t("empty");
  const noMatchLabel: string = t("noMatch");
  const allSentLabel: string = t("allSent");
  const noneSentLabel: string = t("noneSent");
  const errorMessage: string = error ? errorT(error.code) : "";
  const showList: boolean = invitations.length > 0;
  const showEmpty: boolean = data !== undefined && !showList;
  const showError: boolean = error !== null && !showList;

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>): void {
    setSearch(event.currentTarget.value);
  }
  function handleRetry(): void {
    void refetch();
  }
  function renderCards(items: InvitationMessageDto[], doneLabel: string): ReactElement {
    const emptyTabLabel: string = searchText ? noMatchLabel : doneLabel;
    if (items.length === 0) {
      return <p className="py-8 text-center text-base text-muted-foreground">{emptyTabLabel}</p>;
    }
    return <ul className="space-y-4 pt-px">{items.map(renderMessageCard)}</ul>;
  }

  return (
    <main className="mx-auto w-full max-w-xl">
      <h1 className="sr-only">{title}</h1>
      {isPending && (
        <div role="status" className="space-y-4">
          <span className="sr-only">{loadingLabel}</span>
          {loadingCardKeys.map(renderLoadingCard)}
        </div>
      )}
      {showError && (
        <div role="alert" className="space-y-4 py-8 text-center text-base">
          <p className="text-destructive">{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            onClick={handleRetry}
            className="h-12 px-4 text-base"
          >
            {retryLabel}
          </Button>
        </div>
      )}
      {showEmpty && (
        <p className="py-8 text-center text-base text-muted-foreground">{emptyLabel}</p>
      )}
      {showList && (
        <Tabs value={tab} onValueChange={setTab} className="gap-0">
          <div className="sticky top-16 z-10 -mx-4 -mt-4 space-y-4 bg-background p-4 md:-mx-6 md:px-6">
            <Input
              type="search"
              aria-label={searchLabel}
              placeholder={searchLabel}
              autoComplete="off"
              value={search}
              onChange={handleSearchChange}
              className="h-12 text-base md:text-base"
            />
            <TabsList aria-label={tabsLabel} className="h-12! w-full">
              <TabsTrigger value="unsent" className="text-base">
                {unsentLabel}
              </TabsTrigger>
              <TabsTrigger value="sent" className="text-base">
                {sentLabel}
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="unsent">{renderCards(unsent, allSentLabel)}</TabsContent>
          <TabsContent value="sent">{renderCards(sent, noneSentLabel)}</TabsContent>
        </Tabs>
      )}
    </main>
  );
}
