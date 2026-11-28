"use client";

import { Redirect } from "@/components/Redirect";

export default function Moved() {
  return <Redirect to="/signin/?demo=1" />;
}
