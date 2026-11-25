import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "./auth.config";
import { consumeLoginTicket } from "@/lib/login";
import { prisma } from "@/lib/db";

// The credentials provider does not accept passwords directly. The login server action
// (app/(auth)/login/actions.ts) verifies password, rate limit and 2FA, then hands Auth.js a
// short-lived signed ticket. A direct POST to the Auth.js callback without a ticket fails, so the
// rate limiter cannot be bypassed.
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { ticket: {} },
      async authorize(credentials) {
        const ticket = typeof credentials?.ticket === "string" ? credentials.ticket : "";
        const userId = consumeLoginTicket(ticket);
        if (!userId) return null;
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user || !user.active) return null;
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          organizationId: user.organizationId,
          role: user.role,
          sessionVersion: user.sessionVersion,
        } as never;
      },
    }),
  ],
});
