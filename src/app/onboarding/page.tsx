import type { Metadata } from "next";
import { OnboardingClient } from "@/components/OnboardingClient";

export const metadata: Metadata = {
  title: "10-Minute Van Onboarding | PawRoute",
  description:
    "Configure route zip codes, matting buffers, pricing tiers, and generate live booking and calendar links.",
};

export default function OnboardingPage() {
  return <OnboardingClient />;
}
