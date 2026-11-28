import { Suspense } from "react";
import { redirect } from "next/navigation";

async function OpenInterview({ searchParams }: Pick<PageProps<"/patient">, "searchParams">) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["role", "difficulty", "sessionId"]) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  const suffix = query.size ? `?${query.toString()}` : "";
  return redirect(`/session${suffix}`);
}

export default function PatientPage({ searchParams }: PageProps<"/patient">) {
  return (
    <Suspense fallback={<p className="p-5 text-sm">Opening patient interview…</p>}>
      <OpenInterview searchParams={searchParams} />
    </Suspense>
  );
}
