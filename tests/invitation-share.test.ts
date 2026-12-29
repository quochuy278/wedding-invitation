import assert from "node:assert/strict";
import { after, test } from "node:test";
import { shareInvitationLink } from "@/lib/invitations/share-link";

const url = "https://wedding.example.invalid/invitation/ABC123";
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

function stubNavigator(share?: (data: ShareData) => Promise<void>): void {
  Object.defineProperty(globalThis, "navigator", { value: { share }, configurable: true });
}

after(() => {
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
});

test("the share sheet receives the link and a title", async () => {
  const shared: ShareData[] = [];
  stubNavigator(async (data) => {
    shared.push(data);
  });
  assert.equal(await shareInvitationLink(url, "Thiệp mời"), true);
  assert.deepEqual(shared, [{ title: "Thiệp mời", url }]);
});

test("closing the share sheet does not fall back to copying", async () => {
  stubNavigator(async () => {
    throw new DOMException("Share canceled", "AbortError");
  });
  assert.equal(await shareInvitationLink(url, "Thiệp mời"), true);
});

test("a missing or failing share sheet asks the caller to copy the link", async () => {
  stubNavigator();
  assert.equal(await shareInvitationLink(url, "Thiệp mời"), false);
  stubNavigator(async () => {
    throw new DOMException("Not allowed", "NotAllowedError");
  });
  assert.equal(await shareInvitationLink(url, "Thiệp mời"), false);
});
