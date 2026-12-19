"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { MapPin } from "@/server/map";

const MemberMap = dynamic(() => import("./member-map"), {
  ssr: false,
  loading: () => <div className="card h-[60vh] animate-pulse" />,
});

export function MapLoader(props: { pins: MapPin[]; styleUrl: string; center: [number, number]; zoom: number; notice?: ReactNode }) {
  return <MemberMap {...props} />;
}
