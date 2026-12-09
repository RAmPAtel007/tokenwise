import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center gap-4 py-28 text-center">
      <span className="num text-sm text-ink-3">404</span>
      <h1 className="font-display text-5xl">Nothing here.</h1>
      <p className="max-w-sm text-sm text-ink-2">That model isn&apos;t in the catalog. Try the search, or suggest it so it gets added.</p>
      <Link href="/" className="rounded-full bg-ink px-5 py-2.5 text-sm text-bg">Back to the explorer</Link>
    </div>
  );
}
