import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard";
import { GoogleSignInButton } from "@/components/auth-buttons";
import { getCurrentUser } from "@/lib/auth";

export default function Page() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-8 text-center text-ink-2">
          불러오는 중…
        </p>
      }
    >
      <Home />
    </Suspense>
  );
}

async function Home() {
  const user = await getCurrentUser();
  return user ? <Dashboard user={user} /> : <Landing />;
}

function Landing() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-16">
      <h1 className="text-4xl leading-tight font-semibold tracking-tight sm:text-5xl sm:leading-tight">
        오늘 늘어난 1kg,
        <br />
        살일까요 물일까요?
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-ink-2">
        매일 체중을 적으면 7일 이동평균으로 실제 감량 여부를 판정하고, 추세에서
        벗어난 오늘의 노이즈와 내일 체중의 예상 범위를 계산해 드려요.
      </p>
      <div className="mt-10">
        <GoogleSignInButton />
      </div>
    </main>
  );
}
