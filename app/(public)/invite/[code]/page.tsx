import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";
import { InvitationHeroContent } from "@/components/invitation/invitation-hero";
import { InvitationNote } from "@/components/invitation/invitation-note";
import { InvitationSchedule } from "@/components/invitation/invitation-schedule";
import { InvitationVenue } from "@/components/invitation/invitation-venue";
import { SharedInvitationRsvp } from "@/components/invitation/shared-invitation-rsvp";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import type { SharedInvitationDto } from "@/shared/contracts/shared-invitation";
import { formatDottedDate } from "@/shared/utils/date";
import { isInvitationCode, normalizeInvitationCode } from "@/shared/utils/invitation-code";

type SharedInvitationPageProps = { params: Promise<{ code: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t: Awaited<ReturnType<typeof getTranslations>> = await getTranslations("SharedInvitation");
  const title: string = t("metadataTitle");
  const description: string = t("metadataDescription");
  return {
    title,
    description,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
    openGraph: { title, description, type: "website" },
  };
}

export default async function SharedInvitationPage({
  params,
}: SharedInvitationPageProps): Promise<ReactElement> {
  await connection();
  const { code }: { code: string } = await params;
  const normalizedCode: string = normalizeInvitationCode(code);
  const validCode: boolean = isInvitationCode(normalizedCode);
  if (!validCode) notFound();
  const invitation: SharedInvitationDto | null = await sharedInvitationService.get(normalizedCode);
  if (!invitation) notFound();
  const t: Awaited<ReturnType<typeof getTranslations>> = await getTranslations("SharedInvitation");
  const { inviterName }: SharedInvitationDto = invitation;
  const timeZone: string = invitation.address.eventTimeZone ?? "Asia/Ho_Chi_Minh";
  const displayDate: string = formatDottedDate(invitation.address.eventAt, timeZone);
  const greeting: string = t("greeting");
  const action: ReactElement = <SharedInvitationRsvp invitation={invitation} />;
  return (
    <>
      <InvitationHeroContent
        date={invitation.address.eventAt}
        displayDate={displayDate}
        greeting={greeting}
        inviterName={inviterName}
        action={action}
      />
      <InvitationSchedule
        eventAt={invitation.address.eventAt}
        timeZone={timeZone}
        inviterName={inviterName}
      />
      <InvitationVenue venue={invitation.address} inviterName={inviterName} />
      <InvitationNote personalMessage={invitation.personalMessage} inviterName={inviterName} />
    </>
  );
}
