import type { ReactElement, ReactNode } from "react";
import { InvitationPageLayout } from "@/components/invitation/invitation-layout";

type InvitationLayoutProps = { children: ReactNode };

export default function SharedInvitationLayout({ children }: InvitationLayoutProps): ReactElement {
  return <InvitationPageLayout showWishes={false}>{children}</InvitationPageLayout>;
}
