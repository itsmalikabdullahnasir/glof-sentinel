import type { Metadata } from "next";
import { Review } from "./Review";

export const metadata: Metadata = {
  title: "Review",
  robots: { index: false, follow: false },
};

export default function ReviewPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 pt-12 sm:px-6">
      <h1 className="text-4xl font-bold">Review changes</h1>
      <p className="mt-3 max-w-2xl">
        Changes that two trusted images in a row agree on. They are private notes for a person to check, not
        alerts, and nothing here is published.
      </p>
      <Review />
    </div>
  );
}
