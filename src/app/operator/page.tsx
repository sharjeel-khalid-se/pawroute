import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { OperatorClient } from "@/components/OperatorClient";
import { OPERATOR_COOKIE_NAME, verifyOperatorSessionToken } from "@/lib/auth";

async function OperatorLoader() {
  await connection();
  const cookieStore = await cookies();
  const token = cookieStore.get(OPERATOR_COOKIE_NAME)?.value;
  const authorized = verifyOperatorSessionToken(token);
  const configuredPass = process.env.OPERATOR_PASSCODE?.trim();
  const passcodeConfigured = Boolean(
    configuredPass && configuredPass !== "choose_your_admin_password"
  );

  return (
    <OperatorClient
      initialAuthorized={authorized}
      passcodeConfigured={passcodeConfigured}
    />
  );
}

export default function OperatorPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#faf8f4] flex items-center justify-center p-6 text-sm font-medium text-[#1b4332]">
          Loading operator console...
        </div>
      }
    >
      <OperatorLoader />
    </Suspense>
  );
}
