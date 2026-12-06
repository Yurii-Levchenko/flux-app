// Онбординг ще раз — з налаштувань («How to use Mintbinder»).
import { router } from "expo-router";

import { Onboarding } from "../src/Onboarding";

export default function OnboardingScreen() {
  return <Onboarding
      onDone={(next) =>
        next === "scan" ? router.replace("/scan") : next === "plans" ? router.replace("/pro") : router.canGoBack() ? router.back() : router.replace("/")
      }
    />;
}
