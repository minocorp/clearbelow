import type { Metadata } from "next";
import { type CardQuery, ShiftCard } from "./ShiftCard";

export const metadata: Metadata = { title: "Shift handover briefing card" };

export default async function PrintPage({ searchParams }: { searchParams: Promise<CardQuery> }) {
  return <ShiftCard query={await searchParams} />;
}
