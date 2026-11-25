// Edge-safe Auth.js configuration (used by middleware). No database access here.
import type { NextAuthConfig } from "next-auth";

const maxAgeHours = Number(process.env.SESSION_MAX_AGE_HOURS || 12);

export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: maxAgeHours * 3600 },
  trustHost: true,
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        const u = user as unknown as { id: string; organizationId: string; role: string; sessionVersion: number };
        token.uid = u.id;
        token.org = u.organizationId;
        token.role = u.role;
        token.sv = u.sessionVersion;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        Object.assign(session.user, {
          id: token.uid as string,
          organizationId: token.org as string,
          role: token.role as string,
          sessionVersion: token.sv as number,
        });
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
