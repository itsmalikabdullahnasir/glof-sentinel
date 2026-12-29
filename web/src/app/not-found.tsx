import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
      <h1 className="text-4xl font-bold">There is no page here</h1>
      <p className="mt-4">
        The address may be mistyped.{" "}
        <Link href="/" className="link">
          See all lakes
        </Link>
      </p>
    </div>
  );
}
